FROM node:20-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server.js store.js auth.js mailer.js reels.js ./
COPY public ./public
ENV NODE_ENV=production
# PORT and DATA_DIR come from the platform (Render sets PORT automatically).
# Point DATA_DIR at the persistent disk mount, e.g. /var/data.
EXPOSE 10000
CMD ["node", "server.js"]
