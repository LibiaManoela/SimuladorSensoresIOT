from datetime import datetime, timezone
import random
import time
import requests

URL_API = "http://localhost:8080/api/sensor/data"


class SensorSimulado:
    def __init__(self, identificador, tipo, minimo, maximo, casas):
        self.identificador = identificador
        self.tipo = tipo
        self.minimo = minimo
        self.maximo = maximo
        self.casas = casas

    def gerar_valor(self):
        if self.tipo == "motion":
            return float(random.choice([0, 1]))
        valor = random.uniform(self.minimo, self.maximo)
        return round(valor, self.casas) if self.casas else float(round(valor))

    def criar_payload(self, timestamp):
        return {
            "sensorId": self.identificador,
            "type": self.tipo,
            "value": self.gerar_valor(),
            "timestamp": timestamp,
        }


class SimuladorSensores:
    def __init__(self, url=URL_API, intervalo=3):
        self.url = url
        self.intervalo = intervalo
        self.sensores = [
            SensorSimulado("T010", "temperature", 18.0, 34.0, 1),
            SensorSimulado("H001", "humidity", 35.0, 85.0, 1),
            SensorSimulado("L001", "luminosity", 0.0, 1000.0, 0),
            SensorSimulado("M001", "motion", 0.0, 1.0, 0),
        ]

    def executar(self):
        print("Simulador iniciado. Pressione Ctrl+C para encerrar.")
        try:
            while True:
                agora = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
                for sensor in self.sensores:
                    payload = sensor.criar_payload(agora)
                    try:
                        resposta = requests.post(self.url, json=payload, timeout=5)
                        print(f"[{resposta.status_code}] {payload}")
                    except requests.RequestException as erro:
                        print(f"[ERRO] {sensor.identificador}: {erro}")
                time.sleep(self.intervalo)
        except KeyboardInterrupt:
            print("\nSimulador encerrado.")


if __name__ == "__main__":
    SimuladorSensores().executar()