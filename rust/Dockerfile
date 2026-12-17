FROM rust:1.100-bookworm AS build
WORKDIR /app
COPY Cargo.toml Cargo.lock scenario-catalogue.json ./
COPY src ./src
COPY store ./store
COPY web ./web
RUN cargo build --locked --release -p northstar-web

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system northstar && useradd --system --gid northstar --no-create-home northstar
COPY --from=build /app/target/release/northstar-web /usr/local/bin/northstar-web
ENV HOST=0.0.0.0 PORT=3102
USER northstar
EXPOSE 3102
CMD ["/usr/local/bin/northstar-web"]
