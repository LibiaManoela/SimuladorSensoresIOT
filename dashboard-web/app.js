const API_URL = "http://localhost:8080/api/sensor/data";
const LIMITE = 80;
const INTERVALO = 3000;
const PONTOS_SPARK = 16;
const LINHAS_TABELA = 30;
const SEM_SINAL_MS = 12000; // sem leitura por 4 ciclos = sensor sem sinal

const ICONES = {
  temperatura: '<svg viewBox="0 0 24 24"><path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z"/></svg>',
  umidade: '<svg viewBox="0 0 24 24"><path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/></svg>',
  luminosidade: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>',
  movimento: '<svg viewBox="0 0 24 24"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>',
  conectado: '<svg viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>',
  erro: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/></svg>',
  semSinal: '<svg viewBox="0 0 24 24"><path d="M2 2l20 20M8.5 16.5a5 5 0 0 1 7 0M2 8.82a15 15 0 0 1 4.17-2.65M10.66 5c4.01-.36 8.14.9 11.34 3.76M16.85 11.25a10 10 0 0 1 2.22 1.68M5 13a10 10 0 0 1 5.24-2.76M12 20h.01"/></svg>',
  relogio: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  seta: '<svg viewBox="0 0 24 24"><path d="M12 19V5M5 12l7-7 7 7"/></svg>'
};

const SENSORES = {
  T010: { nome: "Temperatura", unidade: "°C", casas: 1, min: 18, max: 34, cor: "--c-temp", classe: "temperatura" },
  H001: { nome: "Umidade", unidade: "%", casas: 1, min: 35, max: 85, cor: "--c-umid", classe: "umidade" },
  L001: { nome: "Luminosidade", unidade: "lx", casas: 0, min: 0, max: 1000, cor: "--c-lum", classe: "luminosidade" },
  M001: { nome: "Movimento", unidade: "", casas: 0, min: 0, max: 1, cor: "--c-mov", classe: "movimento", binario: true }
};
const ORDEM = Object.keys(SENSORES);

const estado = {
  primeira: true,
  ultimoId: 0,
  sessao: 0,
  alertas: 0,
  online: null,
  ultimaResposta: null,
  sensorGrafico: "T010",
  porSensor: {},
  cards: {},
  semSinal: {}
};

const reduzirMovimento = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ===== Utilidades ===== */
const $ = (seletor, raiz = document) => raiz.querySelector(seletor);
const esc = valor => String(valor).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const formatar = (valor, casas) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas }).format(valor);
const formatoHora = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const corDoTema = nome => getComputedStyle(document.documentElement).getPropertyValue(nome).trim();
const comAlfa = (hex, alfa) => `${hex}${Math.round(alfa * 255).toString(16).padStart(2, "0")}`;

function paraData(ts) {
  const data = new Date(ts);
  return Number.isNaN(data.getTime()) ? null : data;
}

function hora(ts) {
  const data = paraData(ts);
  return data ? formatoHora.format(data) : esc(ts);
}

function relativo(ts) {
  const data = paraData(ts);
  if (!data) return esc(ts);
  const segundos = Math.max(0, Math.round((Date.now() - data.getTime()) / 1000));
  if (segundos < 5) return "agora mesmo";
  if (segundos < 60) return `há ${segundos} s`;
  const minutos = Math.floor(segundos / 60);
  if (minutos < 60) return `há ${minutos} min`;
  return `às ${formatoHora.format(data)}`;
}

function textoValor(id, valor) {
  const sensor = SENSORES[id];
  if (!sensor) return esc(valor);
  if (sensor.binario) return Number(valor) ? "Detectado" : "Sem movimento";
  return `${formatar(valor, sensor.casas)} ${sensor.unidade}`;
}

function reiniciarClasse(elemento, classe) {
  elemento.classList.remove(classe);
  void elemento.offsetWidth;
  elemento.classList.add(classe);
}

function animarNumero(elemento, de, para, casas, duracao = 900) {
  cancelAnimationFrame(elemento._quadro);
  if (reduzirMovimento || de === para) {
    elemento.textContent = formatar(para, casas);
    return;
  }
  const inicio = performance.now();
  const passo = agora => {
    const progresso = Math.min(1, (agora - inicio) / duracao);
    const suave = 1 - Math.pow(1 - progresso, 3);
    elemento.textContent = formatar(de + (para - de) * suave, casas);
    if (progresso < 1) elemento._quadro = requestAnimationFrame(passo);
  };
  elemento._quadro = requestAnimationFrame(passo);
}

/* ===== Cards ===== */
function montarCards() {
  $("#cardsSensores").innerHTML = ORDEM.map(id => {
    const sensor = SENSORES[id];
    const indicador = sensor.binario
      ? '<div class="presenca"><span class="presenca-ponto"></span><span class="presenca-texto" data-presenca>Aguardando</span></div>'
      : `<div class="medidor">
           <div class="medidor-trilho"><span data-medidor></span></div>
           <div class="medidor-faixa"><span>${sensor.min}</span><span>${sensor.max} ${sensor.unidade}</span></div>
         </div>`;
    return `
      <article class="card card--${sensor.classe}" data-sensor="${id}" style="--cor: var(${sensor.cor})">
        <header class="card-topo">
          <span class="card-icone">${ICONES[sensor.classe]}</span>
          <h3 class="card-nome">${sensor.nome}</h3>
          <span class="card-sinal">${ICONES.semSinal}Sem sinal</span>
          <span class="card-id">${id}</span>
        </header>
        <div class="card-valor"><span data-valor>--</span><small>${sensor.binario ? "" : sensor.unidade}</small></div>
        ${sensor.binario ? "" : `<p class="tendencia" data-tendencia>${ICONES.seta}<b></b><span>desde a leitura anterior</span></p>`}
        ${indicador}
        <svg class="sparkline" viewBox="0 0 240 56" aria-hidden="true">
          <path class="area" data-area></path>
          <path class="linha" data-linha></path>
          <circle r="3.5" cx="-20" cy="-20" data-ponto></circle>
        </svg>
        <p class="card-ts">${ICONES.relogio}<span data-ts>Aguardando primeira leitura</span></p>
      </article>`;
  }).join("");
}

function desenharSparkline(card, id, lista) {
  const sensor = SENSORES[id];
  const valores = lista.slice(-PONTOS_SPARK).map(item => Number(item.value));
  if (valores.length < 2) return;

  const largura = 240, altura = 56, margem = 6;
  const passoX = largura / (PONTOS_SPARK - 1);
  const pontos = valores.map((valor, i) => {
    const proporcao = Math.min(1, Math.max(0, (valor - sensor.min) / (sensor.max - sensor.min)));
    return [largura - (valores.length - 1 - i) * passoX, altura - margem - proporcao * (altura - margem * 2)];
  });

  let linha = `M ${pontos[0][0].toFixed(1)} ${pontos[0][1].toFixed(1)}`;
  for (let i = 1; i < pontos.length; i++) {
    const [x0, y0] = pontos[i - 1];
    const [x1, y1] = pontos[i];
    if (sensor.binario) {
      const meio = (x0 + x1) / 2;
      linha += ` L ${meio.toFixed(1)} ${y0.toFixed(1)} L ${meio.toFixed(1)} ${y1.toFixed(1)} L ${x1.toFixed(1)} ${y1.toFixed(1)}`;
    } else {
      const meio = (x0 + x1) / 2;
      linha += ` C ${meio.toFixed(1)} ${y0.toFixed(1)} ${meio.toFixed(1)} ${y1.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
    }
  }
  const [xFinal, yFinal] = pontos.at(-1);
  const area = `${linha} L ${xFinal.toFixed(1)} ${altura} L ${pontos[0][0].toFixed(1)} ${altura} Z`;

  $("[data-linha]", card).setAttribute("d", linha);
  $("[data-area]", card).setAttribute("d", area);
  const ponto = $("[data-ponto]", card);
  ponto.setAttribute("cx", xFinal.toFixed(1));
  ponto.setAttribute("cy", yFinal.toFixed(1));
}

function atualizarCards() {
  for (const id of ORDEM) {
    const lista = estado.porSensor[id] || [];
    const ultima = lista.at(-1);
    if (!ultima) continue;

    const anterior = estado.cards[id];
    if (anterior && anterior.id === ultima.id) continue;

    const sensor = SENSORES[id];
    const card = $(`.card[data-sensor="${id}"]`);
    const valor = Number(ultima.value);
    const elValor = $("[data-valor]", card);

    if (sensor.binario) {
      elValor.textContent = textoValor(id, valor);
      card.dataset.ativo = valor ? "1" : "0";
      $("[data-presenca]", card).textContent = valor ? "Presença no ambiente" : "Ambiente sem presença";
    } else {
      const inicial = anterior ? anterior.valor : sensor.min;
      animarNumero(elValor, inicial, valor, sensor.casas);
      const proporcao = Math.min(1, Math.max(0, (valor - sensor.min) / (sensor.max - sensor.min)));
      $("[data-medidor]", card).style.width = `${(proporcao * 100).toFixed(1)}%`;

      const penultima = lista.at(-2);
      const tendencia = $("[data-tendencia]", card);
      if (penultima) {
        const diferenca = valor - Number(penultima.value);
        tendencia.dataset.dir = diferenca > 0 ? "sobe" : diferenca < 0 ? "desce" : "igual";
        $("b", tendencia).textContent = formatar(Math.abs(diferenca), sensor.casas);
        tendencia.classList.add("visivel");
      }
    }

    desenharSparkline(card, id, lista);
    $("[data-ts]", card).textContent = `Atualizado ${relativo(ultima.timestamp)}`;

    if (!estado.primeira) {
      reiniciarClasse(card, "atualizado");
      verificarAlerta(id, anterior ? anterior.valor : null, valor, ultima);
    }
    estado.cards[id] = { id: ultima.id, valor, timestamp: ultima.timestamp };
  }
}

/* ===== Alertas ===== */
function verificarAlerta(id, valorAnterior, valor, leitura) {
  const quando = hora(leitura.timestamp);
  if (id === "M001" && valor === 1 && valorAnterior !== 1) {
    registrarAlerta("Movimento detectado", `Sensor M001 às ${quando}`, "--c-mov", ICONES.movimento);
  }
  if (id === "T010" && valor >= 32 && (valorAnterior === null || valorAnterior < 32)) {
    registrarAlerta("Temperatura acima de 32 °C", `${textoValor(id, valor)} no sensor T010`, "--c-temp", ICONES.temperatura);
  }
  if (id === "H001" && valor <= 40 && (valorAnterior === null || valorAnterior > 40)) {
    registrarAlerta("Umidade abaixo de 40 %", `${textoValor(id, valor)} no sensor H001`, "--c-umid", ICONES.umidade);
  }
}

function registrarAlerta(titulo, texto, corVar, icone) {
  estado.alertas += 1;
  $("#kpiAlertas").textContent = estado.alertas;
  mostrarToast(titulo, texto, corVar, icone);
}

function mostrarToast(titulo, texto, corVar, icone) {
  const caixa = $("#toasts");
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.style.setProperty("--cor", `var(${corVar})`);
  toast.innerHTML = `<span class="toast-icone">${icone}</span><div><strong>${esc(titulo)}</strong><span>${esc(texto)}</span></div>`;
  caixa.append(toast);
  while (caixa.children.length > 3) caixa.firstElementChild.remove();

  setTimeout(() => {
    toast.classList.add("saindo");
    toast.addEventListener("animationend", evento => {
      if (evento.animationName === "toast-sair") toast.remove();
    });
    if (reduzirMovimento) toast.remove();
  }, 4500);
}

/* ===== Tabela ===== */
function linhaTabela(item, nova, ordem = 0) {
  const sensor = SENSORES[item.sensorId];
  const atraso = nova ? ` animation-delay: ${ordem * 70}ms;` : "";
  return `
    <tr class="${nova ? "nova" : ""}" style="--cor: var(${sensor ? sensor.cor : "--c-acento"});${atraso}">
      <td class="td-id">#${esc(item.id)}</td>
      <td><span class="sensor-tag">${esc(sensor ? sensor.nome : item.sensorId)}</span></td>
      <td class="td-valor">${textoValor(item.sensorId, item.value)}</td>
      <td class="td-hora">${hora(item.timestamp)}</td>
    </tr>`;
}

function atualizarTabela(dados, novos) {
  const corpo = $("#tabelaLeituras");
  if (estado.primeira || $(".vazio", corpo)) {
    corpo.innerHTML = dados.length
      ? dados.slice(0, LINHAS_TABELA).map(item => linhaTabela(item, !estado.primeira)).join("")
      : '<tr><td class="vazio" colspan="4">Nenhuma leitura recebida ainda.</td></tr>';
    return;
  }
  corpo.insertAdjacentHTML("afterbegin", novos.map((item, i) => linhaTabela(item, true, i)).join(""));
  while (corpo.rows.length > LINHAS_TABELA) corpo.lastElementChild.remove();
}

/* ===== Gráfico ===== */
let grafico;

function criarAbas() {
  const abas = $("#abas");
  abas.innerHTML = '<span class="aba-indicador"></span>' + ORDEM.map(id => `
    <button class="aba" type="button" role="tab" data-sensor="${id}" aria-selected="${id === estado.sensorGrafico}">${SENSORES[id].nome}</button>
  `).join("");
  abas.addEventListener("click", evento => {
    const botao = evento.target.closest(".aba");
    if (!botao || botao.dataset.sensor === estado.sensorGrafico) return;
    estado.sensorGrafico = botao.dataset.sensor;
    abas.querySelectorAll(".aba").forEach(aba => aba.setAttribute("aria-selected", aba === botao));
    moverIndicador();
    desenharGrafico(true);
  });
  window.addEventListener("resize", moverIndicador);
  moverIndicador();
}

function moverIndicador() {
  const ativa = $('.aba[aria-selected="true"]');
  const indicador = $(".aba-indicador");
  if (!ativa || !indicador) return;
  indicador.style.width = `${ativa.offsetWidth}px`;
  indicador.style.transform = `translateX(${ativa.offsetLeft}px)`;
  indicador.style.setProperty("--cor", `var(${SENSORES[estado.sensorGrafico].cor})`);
}

function criarGrafico() {
  Chart.defaults.font.family = '"Inter", "Segoe UI", sans-serif';
  grafico = new Chart($("#graficoSensores"), {
    type: "line",
    data: {
      labels: [],
      datasets: [{
        data: [],
        borderWidth: 2,
        tension: 0.3,
        fill: true,
        pointRadius: 0,
        pointHoverRadius: 4,
        pointHoverBorderWidth: 2,
        pointHitRadius: 14
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: reduzirMovimento ? 0 : 700, easing: "easeOutQuart" },
      interaction: { intersect: false, mode: "index" },
      plugins: {
        legend: { display: false },
        tooltip: {
          padding: 10,
          cornerRadius: 6,
          borderWidth: 1,
          displayColors: false,
          titleFont: { weight: "600" },
          bodyFont: { size: 13, weight: "600" },
          callbacks: { label: contexto => textoValor(estado.sensorGrafico, contexto.parsed.y) }
        }
      },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 6 } },
        y: { border: { display: false }, ticks: { padding: 8 } }
      }
    }
  });
  aplicarTemaGrafico();
}

function aplicarTemaGrafico() {
  if (!grafico) return;
  const apoio = corDoTema("--apoio");
  const opcoes = grafico.options;
  opcoes.scales.x.ticks.color = apoio;
  opcoes.scales.y.ticks.color = apoio;
  opcoes.scales.y.grid = { color: corDoTema("--grade"), drawTicks: false };
  opcoes.plugins.tooltip.backgroundColor = corDoTema("--fundo-2");
  opcoes.plugins.tooltip.titleColor = apoio;
  opcoes.plugins.tooltip.bodyColor = corDoTema("--titulo");
  opcoes.plugins.tooltip.borderColor = corDoTema("--borda");
  grafico.data.datasets[0].pointHoverBorderColor = corDoTema("--fundo");
  grafico.update("none");
}

function desenharGrafico(trocouSensor) {
  if (!grafico) return;
  const id = estado.sensorGrafico;
  const sensor = SENSORES[id];
  const lista = estado.porSensor[id] || [];
  const cor = corDoTema(sensor.cor);
  const conjunto = grafico.data.datasets[0];

  grafico.data.labels = lista.map(item => hora(item.timestamp));
  conjunto.data = lista.map(item => Number(item.value));
  conjunto.borderColor = cor;
  conjunto.pointHoverBackgroundColor = cor;
  conjunto.stepped = sensor.binario ? "middle" : false;
  conjunto.tension = sensor.binario ? 0 : 0.3;
  conjunto.backgroundColor = contexto => {
    const { ctx, chartArea } = contexto.chart;
    if (!chartArea) return "transparent";
    const degrade = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
    degrade.addColorStop(0, comAlfa(cor, 0.12));
    degrade.addColorStop(1, comAlfa(cor, 0));
    return degrade;
  };

  const eixoY = grafico.options.scales.y;
  if (sensor.binario) {
    Object.assign(eixoY, { min: -0.1, max: 1.1, suggestedMin: undefined, suggestedMax: undefined });
    eixoY.ticks.stepSize = 1;
    eixoY.ticks.callback = valor => (valor === 1 ? "Sim" : valor === 0 ? "Não" : "");
  } else {
    Object.assign(eixoY, { min: undefined, max: undefined, suggestedMin: sensor.min, suggestedMax: sensor.max });
    eixoY.ticks.stepSize = undefined;
    eixoY.ticks.callback = valor => `${formatar(valor, 0)} ${sensor.unidade}`;
  }

  if (trocouSensor) {
    conjunto.data = conjunto.data.map(() => sensor.binario ? 0 : sensor.min);
    grafico.update("none");
    conjunto.data = lista.map(item => Number(item.value));
  }
  grafico.update();
  atualizarEstatisticas(trocouSensor);
}

function atualizarEstatisticas(trocouSensor) {
  const id = estado.sensorGrafico;
  const sensor = SENSORES[id];
  const valores = (estado.porSensor[id] || []).map(item => Number(item.value));
  const caixa = $("#estatisticas");
  let itens;

  if (!valores.length) {
    itens = [["Mínima", "—"], ["Média", "—"], ["Máxima", "—"]];
  } else if (sensor.binario) {
    const deteccoes = valores.filter(Boolean).length;
    itens = [
      ["Detecções", String(deteccoes)],
      ["Tempo com presença", `${formatar((deteccoes / valores.length) * 100, 0)} %`],
      ["Amostras", String(valores.length)]
    ];
  } else {
    const media = valores.reduce((soma, v) => soma + v, 0) / valores.length;
    itens = [
      ["Mínima", textoValor(id, Math.min(...valores))],
      ["Média", textoValor(id, media)],
      ["Máxima", textoValor(id, Math.max(...valores))]
    ];
  }

  caixa.innerHTML = itens.map(([rotulo, valor]) => `<div class="estatistica"><span>${rotulo}</span><strong>${valor}</strong></div>`).join("");
  if (trocouSensor) reiniciarClasse(caixa, "trocando");
}

/* ===== Indicadores e status ===== */
function atualizarKpis(dados, novos) {
  const total = dados.length ? Math.max(...dados.map(item => item.id)) : 0;
  const kpiTotal = $("#kpiTotal");
  const kpiSessao = $("#kpiSessao");
  animarNumero(kpiTotal, Number(kpiTotal.dataset.valor || 0), total, 0, 1200);
  kpiTotal.dataset.valor = total;
  animarNumero(kpiSessao, Number(kpiSessao.dataset.valor || 0), estado.sessao, 0, 600);
  kpiSessao.dataset.valor = estado.sessao;
}

function definirOnline(online) {
  if (estado.online === online) return;
  const anterior = estado.online;
  estado.online = online;
  $("#status").dataset.estado = online ? "online" : "offline";
  $("#statusTexto").textContent = online ? "Ao vivo" : "API offline";
  if (online && anterior === false) {
    mostrarToast("Conexão restabelecida", "Recebendo leituras novamente.", "--c-mov", ICONES.conectado);
  }
  if (!online) {
    mostrarToast("Sem conexão com a API", "Verifique se o servidor está rodando na porta 8080.", "--c-perigo", ICONES.erro);
  }
}

function semSinal(id) {
  const data = estado.cards[id] && paraData(estado.cards[id].timestamp);
  return !data || Date.now() - data.getTime() > SEM_SINAL_MS;
}

function verificarSinal(id) {
  const info = estado.cards[id];
  if (!info) return;
  const card = $(`.card[data-sensor="${id}"]`);
  const caiu = semSinal(id);
  $("[data-ts]", card).textContent = caiu ? `Última leitura ${relativo(info.timestamp)}` : `Atualizado ${relativo(info.timestamp)}`;

  // com a API fora do ar, todos parariam juntos: o aviso de conexão já cobre esse caso
  if (!estado.online || estado.semSinal[id] === caiu) return;
  const primeiraVerificacao = estado.semSinal[id] === undefined;
  estado.semSinal[id] = caiu;
  card.classList.toggle("sem-sinal", caiu);

  if (caiu) {
    registrarAlerta(`${SENSORES[id].nome} sem sinal`, `O sensor ${id} parou de enviar leituras.`, "--c-perigo", ICONES.semSinal);
  } else if (!primeiraVerificacao) {
    mostrarToast(`${SENSORES[id].nome} voltou`, `O sensor ${id} voltou a enviar leituras.`, "--c-ok", ICONES.conectado);
  }
}

function relogio() {
  ORDEM.forEach(verificarSinal);
  $("#kpiAtivos").textContent = ORDEM.filter(id => !semSinal(id)).length;

  const sub = $("#statusSub");
  if (estado.ultimaResposta && estado.online) {
    const segundos = Math.round((Date.now() - estado.ultimaResposta) / 1000);
    sub.textContent = segundos < 2 ? "· agora" : `· há ${segundos} s`;
  } else {
    sub.textContent = "";
  }
}

/* ===== Ciclo principal ===== */
function processar(dados) {
  const maiorId = dados.length ? Math.max(...dados.map(item => item.id)) : 0;
  const novos = estado.primeira ? [] : dados.filter(item => item.id > estado.ultimoId);
  if (!estado.primeira && !novos.length) return;

  estado.porSensor = {};
  for (const item of [...dados].sort((a, b) => a.id - b.id)) {
    (estado.porSensor[item.sensorId] ??= []).push(item);
  }
  estado.sessao += novos.length;

  atualizarCards();
  atualizarTabela(dados, novos);
  desenharGrafico(false);
  atualizarKpis(dados, novos);

  if (novos.length) reiniciarClasse($("#status"), "ping");
  estado.ultimoId = Math.max(estado.ultimoId, maiorId);
  estado.primeira = false;
  relogio();
}

async function buscarLeituras() {
  try {
    const resposta = await fetch(`${API_URL}?limite=${LIMITE}`, { cache: "no-store" });
    if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
    const dados = await resposta.json();
    definirOnline(true);
    estado.ultimaResposta = Date.now();
    processar(dados);
  } catch (erro) {
    console.error("Falha ao buscar leituras:", erro);
    definirOnline(false);
  } finally {
    setTimeout(buscarLeituras, INTERVALO);
  }
}

/* ===== Tema ===== */
function iniciarTema() {
  const salvo = localStorage.getItem("tema");
  if (salvo) document.documentElement.dataset.tema = salvo;
  $("#botaoTema").addEventListener("click", () => {
    const novo = document.documentElement.dataset.tema === "escuro" ? "claro" : "escuro";
    document.documentElement.dataset.tema = novo;
    localStorage.setItem("tema", novo);
    aplicarTemaGrafico();
    desenharGrafico(false);
  });
}

iniciarTema();
montarCards();
criarAbas();
criarGrafico();
atualizarEstatisticas(false);
buscarLeituras();
setInterval(relogio, 1000);
