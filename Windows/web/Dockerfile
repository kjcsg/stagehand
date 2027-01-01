# Built from dist-web: `npm run web`, then `docker build -t stagehand-web dist-web`.
FROM node:24-alpine
WORKDIR /app
COPY server.cjs LICENSE NOTICE ./
COPY window ./window
ENV NODE_ENV=production STAGEHAND_ROOMS=/rooms STAGEHAND_DATA=/data STAGEHAND_PORT=57140
EXPOSE 57140
# Wherever it runs, it is given the user that owns the shared folder with --user, so the rooms' computers can change what it writes.
USER node
HEALTHCHECK --interval=60s --timeout=5s CMD wget -qO /dev/null http://127.0.0.1:57140/api/me || exit 1
CMD ["node", "server.cjs"]
