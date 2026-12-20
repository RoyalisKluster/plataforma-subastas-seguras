# Plataforma de Subastas Seguras de Bienes Físicos

Sistema distribuido para la subasta confiable de productos y bienes físicos, diseñado bajo los principios de **Diseño Dirigido por el Dominio (DDD)**, **Arquitectura Hexagonal (Puertos y Adaptadores)** y **Arquitectura de Microservicios Políglota**.

---

## 1. Problemática Abordada y Valor Agregado

Las plataformas convencionales de subastas en línea sufren tres vulnerabilidades críticas:
1. **Incumplimiento de pago (*Default*):** Postores que ofertan sin respaldo económico y abandonan la compra al ganar.
2. **Inflado fraudulento de precios (*Shill Bidding* / Colusión):** Vendedores que emplean cuentas cómplices o dispositivos compartidos para elevar artificialmente las ofertas sobre su propio bien.
3. **Desventaja horaria y opacidad en la adjudicación:** Compradores que no pueden vigilar el último segundo y ausencia de pruebas verificables de que el historial de pujas no fue alterado.

### Valor Agregado de Nuestra Propuesta
* **Custodia de Garantía Financiera (*Escrow*) con Patrón Saga:** Retención automática de un porcentaje de garantía antes de admitir cada puja y liberación compensatoria inmediata a los postores superados.
* **Motor Antifraude en Tiempo Real (*Shill Bidding Detector*):** Evaluación asíncrona de huellas de dispositivo, afinidad sospechosa postor-vendedor y ráfagas anómalas, con congelamiento preventivo de la subasta mediante eventos.
* **Agentes Autónomos de Autopuja (*Proxy Bidding*):** Ejecución reactiva en Go de contrapujas incrementales respetando el tope secreto del comprador, combinada con política *Anti-Francotirador* (*Anti-Sniping*).
* **Notaría Criptográfica Inmutable (Cadena SHA-256):** Sellado criptográfico encadenado de cada operación y emisión de un Certificado de Adjudicación auditable vía REST y **GraphQL**.

---

## 2. Arquitectura del Sistema y Diversidad Tecnológica

Todo el tráfico de la `interfaz-web` ingresa exclusivamente a través de `puerta-enlace-api` (**API Gateway**), que centraliza la **autenticación de usuarios y JWT**, *Rate Limiting* y *Circuit Breaker*. Los 6 microservicios internos mantienen una **única responsabilidad de negocio** y autonomía estricta de datos (*Database per Service*):

| Componente | Tecnología / Lenguaje | Persistencia Propia | Responsabilidad Única |
| :--- | :--- | :--- | :--- |
| **`puerta-enlace-api`** | Node.js + Express (TS) | **PostgreSQL** (`BD_AUTENTICACION_URL`) | Punto único de entrada, **autenticación (registro/ingreso/JWT)**, *Rate Limiting* y *Circuit Breaker*. |
| **MS-1: `servicio-catalogo`** | TypeScript + **NestJS** | **PostgreSQL** (`BD_CATALOGO_URL`) | Catálogo y ciclo de disponibilidad de bienes físicos (`DISPONIBLE`, `EN_SUBASTA`, `ADJUDICADO`). |
| **MS-2: `servicio-subastas`** | TypeScript + **Node.js** | **PostgreSQL** (`BD_SUBASTAS_URL`) + **Redis** | *Core Domain*: Agregado `Subasta`, pujas, política *Anti-Sniping* y coordinación Saga. |
| **MS-3: `servicio-billetera`** | **Python** + **FastAPI** | **PostgreSQL** (`BD_BILLETERA_URL`) | Saldos con precisión decimal, retención/liberación *Escrow* y liquidación Saga. |
| **MS-4: `servicio-autopuja`** | **Go (Golang)** | **MongoDB** (`BD_AUTOPUJAS_URL`) | Agentes reactivos de autopuja (*Proxy Bidding*) impulsados por eventos de RabbitMQ. |
| **MS-5: `servicio-antifraude`** | **Python** + **FastAPI** | **MongoDB** (`BD_ANTIFRAUDE_URL`) | Heurísticas contra *Shill Bidding*, alertas y emisión de eventos de congelamiento. |
| **MS-6: `servicio-notaria`** | **Python** + **FastAPI** + **GraphQL** | **MongoDB** (`BD_NOTARIA_URL`) | Cadena inmutable de hashes SHA-256 y certificados de adjudicación vía REST y GraphQL. |
| **`interfaz-web`** | **React 18** + TypeScript + Vite | — | Interfaz modular conectada exclusivamente a la Puerta de Enlace API. |
| **`broker-mensajeria`** | **RabbitMQ 3** | Volumen persistente | Bus de eventos asíncronos (`eventos.subastas`). |

### Estructura Interna Hexagonal en Cada Microservicio
Cada microservicio aísla sus reglas de negocio en tres capas concéntricas:
* `dominio/`: Entidades, Raíces de Agregado, Objetos de Valor, Políticas, Especificaciones, Excepciones de Dominio y Puertos (interfaces).
* `aplicacion/`: Casos de uso que orquestan las operaciones del negocio.
* `infraestructura/`: Adaptadores de entrada (controladores REST, resolvers GraphQL, consumidores RabbitMQ) y adaptadores de salida (repositorios SQL/NoSQL, clientes HTTP, publicadores AMQP).

---

## 3. Requisitos e Instrucciones de Ejecución con Docker Compose

### Requisitos Previos
* **Docker Desktop** (con Docker Engine y Docker Compose v2).
* **Git** instalado.

### Levantar Todo el Ecosistema
1. Crear el archivo local `.env` a partir de la plantilla y completar sus credenciales locales (`.env` está excluido en `.gitignore` y `.dockerignore` para no exponer secretos):
   ```bash
   cp .env.example .env
   ```
2. Construir las imágenes y levantar todos los contenedores en segundo plano:
   ```bash
   docker compose up --build -d
   ```
3. Verificar el estado de los contenedores:
   ```bash
   docker compose ps
   ```

### Puntos de Acceso Principales
* **Interfaz Web (Frontend):** http://localhost:5173
* **Puerta de Enlace API (Salud y Circuitos):** http://localhost:8080/salud
* **Catálogo vía API Gateway:** http://localhost:8080/api/v1/bienes
* **Subastas vía API Gateway:** http://localhost:8080/api/v1/subastas
* **Alertas Antifraude vía API Gateway:** http://localhost:8080/api/v1/antifraude/alertas
* **Certificados Notariales vía API Gateway:** http://localhost:8080/api/v1/notaria/certificados
* **Explorador GraphQL (Notaría SHA-256):** http://localhost:8080/graphql
* **Panel de Administración RabbitMQ:** http://localhost:15672 *(usando las credenciales definidas en su `.env` local)*

### Detener los Servicios
```bash
docker compose down
```
*(Agregue `-v` únicamente si desea eliminar los volúmenes persistentes).*
