# okproof in a container: the npm package of the given version on a pinned Node base.
#   docker build -t okproof/okproof:0.5.0 packaging/docker
#   (another version: --build-arg OKPROOF_VERSION=<v> --build-arg OKPROOF_SHA512=<hex sha512 of okproof-<v>.tgz>;
#    `npm view okproof@<v> dist.integrity` prints it as base64, `node -e "console.log(Buffer.from('<base64>','base64').toString('hex'))"` makes it hex)
#   docker run --rm -v "$PWD:/work" okproof/okproof:0.5.0 check
# The base image is pinned by digest (node:22-alpine); Dependabot's docker ecosystem can keep it current.
FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a

ARG OKPROOF_VERSION=0.5.0
# SHA-512 (hex) of okproof-${OKPROOF_VERSION}.tgz as published on npm. The build fails if the download does not match.
ARG OKPROOF_SHA512=b37af214088fc75e0a621be0d526eff2d334b99f91bb3a02f84aca244cc58b9c19c9678a1ae958dde648940c02c73ea138f156b241e4e60c7c5a86d5cf1dd285

LABEL org.opencontainers.image.title="okproof" \
      org.opencontainers.image.description="Checks a pull request against its issue's acceptance criteria, criterion by criterion." \
      org.opencontainers.image.source="https://github.com/okproof/okproof" \
      org.opencontainers.image.url="https://okproof.github.io/okproof/" \
      org.opencontainers.image.licenses="Apache-2.0" \
      org.opencontainers.image.version="${OKPROOF_VERSION}"

# okproof has no runtime dependencies. The tarball is fetched from the registry and checked against the pinned hash
# before anything is installed; --ignore-scripts: nothing runs at install time.
RUN set -eu; \
    tgz="okproof-${OKPROOF_VERSION}.tgz"; \
    wget -q -O "/tmp/$tgz" "https://registry.npmjs.org/okproof/-/$tgz"; \
    echo "${OKPROOF_SHA512}  /tmp/$tgz" | sha512sum -c -; \
    npm install --global --ignore-scripts "/tmp/$tgz"; \
    rm -f "/tmp/$tgz"; \
    npm cache clean --force

USER node
WORKDIR /work
ENTRYPOINT ["okproof"]
CMD ["--help"]
