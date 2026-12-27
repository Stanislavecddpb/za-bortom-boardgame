FROM node:22-slim
WORKDIR /app
ENV PUPPETEER_SKIP_DOWNLOAD=1
COPY . .
RUN npm ci --include=dev && npm run build && npm cache clean --force
ENV PORT=3001 MATCHES_DIR=/data/matches
EXPOSE 3001
CMD ["npm", "start"]
