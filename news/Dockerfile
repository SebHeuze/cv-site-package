# Static site: nothing to build, nginx serves the files as they are.
FROM nginx:alpine

COPY nginx.conf /etc/nginx/nginx.conf
COPY public /usr/share/nginx/html

# Unprivileged port and temp paths (nginx.conf): the container runs under the
# uid that owns the digests, which Horizon writes in mode 0600.
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget --quiet --tries=1 --spider http://127.0.0.1:8080/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
