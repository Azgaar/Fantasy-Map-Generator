# Build stage
FROM node:24-alpine AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci

# Copy source code
COPY ./src ./src
COPY ./public ./public
# Bundled via ?raw imports and the latest-update plugin
COPY ./docs ./docs
COPY ./obsidian-plugin ./obsidian-plugin
COPY ./scripts ./scripts
COPY tsconfig.json .
COPY vite.config.ts .

# Build the application
ENV NETLIFY=true
RUN npm run build

# Production stage
FROM nginx:stable-alpine

# Copy built files from builder stage
COPY --from=builder /app/dist /usr/share/nginx/html

# Copy the customized nginx config file to the nginx folder
COPY .docker/default.conf /etc/nginx/conf.d/default.conf
