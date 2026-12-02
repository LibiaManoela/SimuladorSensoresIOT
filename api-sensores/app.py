import sqlite3
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

DB_PATH = "api-sensores/sensores.db"


class LeituraSensor(BaseModel):
    sensorId: str
    type: str
    value: float
    timestamp: str


def iniciar_banco():
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS leituras (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                sensorId TEXT NOT NULL,
                value REAL NOT NULL,
                timestamp TEXT NOT NULL
            )
            """
        )


iniciar_banco()


@app.post("/api/sensor/data", status_code=201)
def receber_leitura(leitura: LeituraSensor):
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            "INSERT INTO leituras (sensorId, value, timestamp) VALUES (?, ?, ?)",
            (leitura.sensorId, leitura.value, leitura.timestamp),
        )
    return {"status": "salvo"}


@app.get("/api/sensor/data")
def listar_leituras(limite: int = 50):
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        linhas = conn.execute(
            "SELECT id, sensorId, value, timestamp FROM leituras ORDER BY id DESC LIMIT ?",
            (limite,),
        ).fetchall()
    return [dict(linha) for linha in linhas]