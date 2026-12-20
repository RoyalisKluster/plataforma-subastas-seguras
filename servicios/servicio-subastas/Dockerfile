FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run compilar
EXPOSE 3002
CMD ["npm", "run", "iniciar"]
