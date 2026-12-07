ARG NODE_IMAGE
ARG DB_IMAGE
ARG AUTH_IMAGE
ARG REST_IMAGE
FROM ${NODE_IMAGE} AS app
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Public inputs only. Runtime signing material is generated after isolation.
RUN --network=none NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:55321 NEXT_PUBLIC_SUPABASE_ANON_KEY=digest-fixture-anon NEXT_PUBLIC_REQUIRE_PHONE_VERIFICATION=false npm run build
FROM ${AUTH_IMAGE} AS auth
FROM ${REST_IMAGE} AS rest
FROM ${DB_IMAGE} AS pg
# Start with no inherited volumes, exposed ports, entrypoint or health check.
FROM scratch
COPY --from=pg / /
COPY --from=app /usr/local/bin/node /usr/local/bin/node
COPY --from=app /app /app
COPY --from=auth /usr/local/bin/auth /usr/local/bin/auth
COPY --from=auth /usr/local/etc/auth/migrations /usr/local/etc/auth/migrations
COPY --from=rest /bin/postgrest /usr/local/bin/postgrest
ENV PATH=/usr/lib/postgresql/17/bin:/usr/local/bin:/usr/bin:/bin HOME=/tmp NEXT_TELEMETRY_DISABLED=1
USER postgres
WORKDIR /app
ENTRYPOINT ["/usr/local/bin/node","scripts/digest-private/inside.mjs"]
