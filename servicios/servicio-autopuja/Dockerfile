FROM golang:1.22-alpine AS compilador
WORKDIR /app
COPY go.mod ./
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -o /binario-autopuja ./cmd/servidor/principal.go

FROM alpine:3.20
WORKDIR /app
COPY --from=compilador /binario-autopuja ./binario-autopuja
EXPOSE 3004
CMD ["./binario-autopuja"]
