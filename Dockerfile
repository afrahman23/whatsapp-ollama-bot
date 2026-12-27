FROM node:24-slim

WORKDIR /app

# Install dependensi saja terlebih dahulu agar cache layer Docker optimal
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Salin source code aplikasi
COPY bot.js bot-group.js web-dashboard.js verifikasi-pembayaran.js event-helper.js start.js dashboard.html ./

ENV NODE_ENV=production
EXPOSE 3000

CMD ["npm", "start"]
