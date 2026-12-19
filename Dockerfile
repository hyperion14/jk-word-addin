# 第一阶段：使用Node.js 22版本构建Vue项目
FROM node:22.21.1-alpine3.22 as build-stage
WORKDIR /app

# 复制项目文件并安装依赖
COPY package.json package-lock.json ./
RUN apk add g++ make py3-pip
RUN npm ci
COPY . .
RUN npm run build

# 第二阶段：使用Nginx构建生产环境镜像
FROM nginx:alpine
COPY --from=build-stage /app/dist /usr/share/nginx/html
# Konfiguration als Template: das nginx-Image setzt beim Start nur CSP_-Variablen ein (envsubst).
# CSP_CONNECT_SRC_EXTRA leer = Variante 1 "Proxy" (CSP streng); Pruefung in 15-csp-connect-src.envsh.
ENV NGINX_ENVSUBST_FILTER=^CSP_
ENV CSP_CONNECT_SRC_EXTRA=""
# Stock-Konfiguration entfernen: wird das Template beim Start nicht gerendert, startet nginx ohne Server-Block
# statt mit der Standardkonfiguration ohne CSP und Proxy.
RUN rm -f /etc/nginx/conf.d/default.conf
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --chmod=755 docker/15-csp-connect-src.envsh /docker-entrypoint.d/15-csp-connect-src.envsh
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]