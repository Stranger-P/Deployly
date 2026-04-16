# 1. Base Image: Alpine for incredibly fast cold starts (~5MB)
FROM node:18-alpine

# 2. Install required dependencies
RUN apk add --no-cache git bash

# 3. Security: Create a non-root user
RUN addgroup -S deployly_group && adduser -S deployly_worker -G deployly_group

# 4. Set up the working directory and Cache Variables
ENV HOME=/home/deployly_worker
# Explicitly tell NPM where to store its cache so we can mount a volume to it
ENV NPM_CONFIG_CACHE=$HOME/.npm-cache 

WORKDIR $HOME/app

# 5. Pre-create the cache directory with correct ownership
# This prevents Docker from auto-creating it as root when mounting the volume
RUN mkdir -p $NPM_CONFIG_CACHE && chown -R deployly_worker:deployly_group $NPM_CONFIG_CACHE

# 6. Copy built files (IMPORTANT CHANGE)
COPY --chown=deployly_worker:deployly_group dist/ $HOME/app/dist/

# 7. Copy execution script
COPY --chown=deployly_worker:deployly_group main.sh $HOME/app/main.sh

# 8. Hardening: Make scripts executable but read-only
RUN chmod 500 $HOME/app/main.sh

# 9. Switch to the non-root user BEFORE the entrypoint
USER deployly_worker

# 10. Define the entrypoint
ENTRYPOINT["/home/deployly_worker/app/main.sh"]