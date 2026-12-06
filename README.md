# Simulador de Sensores IoT

Projeto didático para simular sensores IoT, enviar leituras para uma API REST e exibi-las em um dashboard web.

## Componentes

- `api-sensores/app.py`: API FastAPI que recebe e lista leituras.
- `api-sensores/sensores.db`: banco SQLite criado automaticamente pela API.
- `simulador-iot/simulador.py`: gera leituras periódicas dos sensores.
- `dashboard-web/index.html`, `estilo.css` e `app.js`: dashboard com cards animados, gráfico por sensor, tabela ao vivo, alertas e tema claro/escuro.

## Sensores simulados

| Sensor | ID | Tipo | Faixa |
|---|---|---|---|
| Temperatura | `T010` | `temperature` | 18 a 34 |
| Umidade | `H001` | `humidity` | 35 a 85 |
| Luminosidade | `L001` | `luminosity` | 0 a 1000 |
| Movimento | `M001` | `motion` | 0 ou 1 |

## Requisitos

- Python 3.10 ou superior
- Navegador web
- Conexão com internet para carregar o Chart.js pelo CDN

## Instalação

No diretório raiz do projeto, crie e ative um ambiente virtual:

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1

```

Instale as dependências:

```powershell
pip install fastapi uvicorn pydantic requests

```

## Executando o projeto

Abra três terminais no diretório raiz.

### 1. Iniciar a API

```powershell
uvicorn api-sensores.app:app --host 0.0.0.0 --port 8080 --reload

```

A documentação interativa da API fica disponível em:

* Swagger UI: http://localhost:8080/docs
* OpenAPI: http://localhost:8080/openapi.json

### 2. Iniciar o simulador

```powershell
python simulador-iot/simulador.py
```

O simulador envia uma leitura de cada sensor a cada 3 segundos. Os valores variam aos poucos a partir da leitura anterior e seguem um dia simulado (por padrão, 10 minutos = 1 dia): a temperatura sobe à tarde, a umidade cai quando esquenta, a luminosidade vai a quase zero à noite e o movimento é mais frequente de dia.

O dashboard marca como "Sem sinal" o sensor que passa 12 segundos sem enviar e avisa quando ele volta. Por padrão, os quatro sensores enviam sempre; as falhas só acontecem com as opções abaixo.

Opções:

| Opção | Efeito |
| --- | --- |
| `--intervalo 3` | segundos entre envios |
| `--ciclo-dia 600` | duração de um dia simulado, em segundos |
| `--simular-falhas` | cada sensor pode ficar de 15 a 40 s sem enviar |
| `--chance-falha 0.01` | chance de queda por envio com `--simular-falhas` (0 a 1) |
| `--desligar H001 L001` | sensores que não enviam nada |

Exemplo para demonstrar a queda de um sensor:

```powershell
python simulador-iot/simulador.py --desligar H001
```

### 3. Abrir o dashboard

Abra o arquivo [dashboard-web/index.html](https://www.google.com/search?q=dashboard-web/index.html) no navegador ou execute um servidor web local:

```powershell
python -m http.server 5500 --directory dashboard-web

```

Depois, acesse http://localhost:5500.

## API

### Registrar leitura

```http
POST /api/sensor/data
Content-Type: application/json

```

Exemplo de corpo:

```json
{
  "sensorId": "T010",
  "type": "temperature",
  "value": 26.4,
  "timestamp": "2026-12-01T20:50:19Z"
}

```

Resposta:

```json
{
  "status": "salvo"
}

```

### Listar leituras

```http
GET /api/sensor/data?limite=50

```

O parâmetro `limite` define o número máximo de leituras retornadas, em ordem decrescente de registro.

## Banco de dados

Na primeira inicialização da API, o SQLite cria a tabela `leituras` em `api-sensores/sensores.db`.

Campos persistidos:

* `id`: identificador automático
* `sensorId`: identificador do sensor
* `value`: valor medido
* `timestamp`: data e hora da leitura


<FollowUp label="Quer que eu ajude a montar o roteiro do vídeo explicativo?" query="Pode montar um roteiro prático para gravar o vídeo explicativo demonstrando o código e o sistema funcionando?"/>
