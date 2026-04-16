# Deployly IAM Architecture

To maintain a strict "blast radius," Deployly uses exactly four distinct IAM identities.

### 1. Developer IAM User (Local Development)

- **Purpose:** Used only on your local machine via `.env.local`.
- **Permissions:**
  - `ecs:RunTask` (to test spinning up containers)
  - `ecr:GetAuthorizationToken` & `ecr:BatchGetImage`
  - `s3:*` **only** on the specific deployment S3 bucket.
- **Constraints:** No IAM editing, no billing access, no EC2 access.

### 2. ECS Task Execution Role (AWS Managed)

- **Purpose:** Allows the ECS infrastructure to pull our Docker image from ECR and send logs to CloudWatch.
- **Permissions:** `AmazonECSTaskExecutionRolePolicy` (AWS Managed).

### 3. Build Container Task Role (The Worker)

- **Purpose:** The role assigned to the actual running `node:18-alpine` build container.
- **Permissions:**
  - `s3:PutObject` scoped _strictly_ to `arn:aws:s3:::deployly-deployments/${aws:PrincipalTag/ProjectId}/*`.
- **Security:** This prevents a malicious user from writing a build script that overwrites another user's deployed website.

### 4. GitHub Actions CI Role (OIDC)

- **Purpose:** CI/CD pipeline deployment.
- **Permissions:** Push to ECR, update ECS task definitions.
- **Security:** Uses OpenID Connect (OIDC). **NO LONG-LIVED ACCESS KEYS.** Temporary tokens only, restricted to the `main` branch of our GitHub repo.
