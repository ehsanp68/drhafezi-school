FROM node:20-alpine

WORKDIR /app

# نصب وابستگی‌ها (لایهٔ جدا برای کش بهتر)
COPY package*.json ./
RUN npm install --omit=dev --no-audit --no-fund

COPY . .

ENV NODE_ENV=production
ENV PORT=8787
ENV HOST=0.0.0.0
ENV BASE_PATH=/rubino
ENV DATA_DIR=/data

# نشست حساب روبینو اینجا نگهداری می‌شود؛ این حجم را بک‌آپ بگیرید
VOLUME ["/data"]

EXPOSE 8787
CMD ["node", "server.js"]
