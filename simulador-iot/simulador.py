import argparse
import math
import random
import time
from datetime import datetime, timezone

import requests

URL_API = "http://localhost:8080/api/sensor/data"


def onda_diaria(fase, pico=0.625):
    """Curva de -1 a 1 ao longo do dia, com máximo na fase do pico (0,625 = 15h)."""
    return math.cos(2 * math.pi * (fase - pico))


class SensorSimulado:
    """Sensor contínuo: o valor anda aos poucos em direção a um alvo que muda ao longo do dia."""

    def __init__(self, identificador, tipo, minimo, maximo, casas, alvo, ruido, retorno=0.15):
        self.identificador = identificador
        self.tipo = tipo
        self.minimo = minimo
        self.maximo = maximo
        self.casas = casas
        self.alvo = alvo
        self.ruido = ruido
        self.retorno = retorno
        self.valor = None
        self.offline_ate = 0.0

    def gerar_valor(self, fase):
        alvo = self.alvo(fase)
        if self.valor is None:
            self.valor = alvo
        self.valor += (alvo - self.valor) * self.retorno + random.gauss(0, self.ruido)
        self.valor = min(max(self.valor, self.minimo), self.maximo)
        return round(self.valor, self.casas) if self.casas else float(round(self.valor))

    def criar_payload(self, timestamp, fase):
        return {
            "sensorId": self.identificador,
            "type": self.tipo,
            "value": self.gerar_valor(fase),
            "timestamp": timestamp,
        }


class SensorMovimento(SensorSimulado):
    """Sensor binário: a presença tende a continuar por alguns ciclos e é mais comum de dia."""

    def __init__(self, identificador):
        super().__init__(identificador, "motion", 0, 1, 0, alvo=None, ruido=0)
        self.presente = False

    def gerar_valor(self, fase):
        dia = 0.25 <= fase < 0.75
        if self.presente:
            self.presente = random.random() < 0.75
        else:
            self.presente = random.random() < (0.2 if dia else 0.05)
        return 1.0 if self.presente else 0.0


class SimuladorSensores:
    def __init__(self, url=URL_API, intervalo=3, ciclo_dia=600, chance_falha=0.0, desligados=()):
        self.url = url
        self.intervalo = intervalo
        self.ciclo_dia = ciclo_dia
        self.chance_falha = chance_falha
        self.desligados = {sensor.upper() for sensor in desligados}
        self.inicio = time.monotonic()
        # Reaproveita a mesma conexão HTTP entre os envios. No Windows, abrir uma
        # conexão nova com "localhost" a cada leitura chega a levar 2 segundos.
        self.http = requests.Session()
        self.sensores = [
            SensorSimulado(
                "T010", "temperature", 18.0, 34.0, 1,
                alvo=lambda fase: 26 + 6 * onda_diaria(fase),
                ruido=0.25,
            ),
            SensorSimulado(
                "H001", "humidity", 35.0, 85.0, 1,
                alvo=lambda fase: 60 - 18 * onda_diaria(fase),
                ruido=0.6,
            ),
            SensorSimulado(
                "L001", "luminosity", 0.0, 1000.0, 0,
                alvo=lambda fase: 5 + 900 * max(0.0, math.sin(math.pi * (fase - 0.25) / 0.5)),
                ruido=12,
                retorno=0.3,
            ),
            SensorMovimento("M001"),
        ]

    def fase_do_dia(self):
        """Posição no dia simulado: 0 = meia-noite, 0,5 = meio-dia."""
        decorrido = time.monotonic() - self.inicio
        return (0.3 + decorrido / self.ciclo_dia) % 1

    def sensor_online(self, sensor, agora):
        if sensor.identificador in self.desligados:
            return False
        if agora < sensor.offline_ate:
            return False
        if self.chance_falha and random.random() < self.chance_falha:
            duracao = random.randint(15, 40)
            sensor.offline_ate = agora + duracao
            print(f"[SEM SINAL] {sensor.identificador} ficará {duracao} s sem enviar (falha simulada)")
            return False
        return True

    def executar(self):
        print("Simulador iniciado. Pressione Ctrl+C para encerrar.")
        print(f"Enviando para {self.url} a cada {self.intervalo:g} s. Um dia simulado dura {self.ciclo_dia:g} s.")
        if self.chance_falha:
            print(f"Falhas simuladas ativas: {self.chance_falha:.0%} de chance por envio.")
        if self.desligados:
            print(f"Sensores desligados: {', '.join(sorted(self.desligados))}")
        try:
            while True:
                agora = time.monotonic()
                fase = self.fase_do_dia()
                timestamp = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
                horas = int(fase * 24)
                minutos = int((fase * 24 - horas) * 60)
                print(f"--- {horas:02d}:{minutos:02d} no dia simulado ---")
                for sensor in self.sensores:
                    if not self.sensor_online(sensor, agora):
                        continue
                    payload = sensor.criar_payload(timestamp, fase)
                    try:
                        resposta = self.http.post(self.url, json=payload, timeout=5)
                        print(f"[{resposta.status_code}] {payload}")
                    except requests.RequestException as erro:
                        print(f"[ERRO] {sensor.identificador}: {erro}")
                time.sleep(self.intervalo)
        except KeyboardInterrupt:
            print("\nSimulador encerrado.")


def ler_argumentos():
    parser = argparse.ArgumentParser(description="Simula sensores IoT enviando leituras para a API.")
    parser.add_argument("--url", default=URL_API, help="endereço da API (padrão: %(default)s)")
    parser.add_argument("--intervalo", type=float, default=3, help="segundos entre envios (padrão: %(default)s)")
    parser.add_argument("--ciclo-dia", type=float, default=600, help="duração de um dia simulado em segundos (padrão: %(default)s)")
    parser.add_argument("--simular-falhas", action="store_true", help="faz os sensores ficarem sem sinal de vez em quando")
    parser.add_argument("--chance-falha", type=float, default=0.01, help="chance de queda por envio com --simular-falhas, de 0 a 1 (padrão: %(default)s)")
    parser.add_argument("--desligar", nargs="+", default=[], metavar="ID", help="sensores que não enviam nada (ex.: --desligar H001 L001)")
    return parser.parse_args()


if __name__ == "__main__":
    args = ler_argumentos()
    SimuladorSensores(
        url=args.url,
        intervalo=args.intervalo,
        ciclo_dia=args.ciclo_dia,
        chance_falha=args.chance_falha if args.simular_falhas else 0,
        desligados=args.desligar,
    ).executar()
