# CloudDeploy — Containerized Application Operations Dashboard

CloudDeploy is a medium-level portfolio project for learning how a small full-stack app moves from local containers to a Kubernetes deployment. It includes a React operations dashboard, an Express API, Docker Compose, Kubernetes manifests, an ECR publishing workflow, and Prometheus/Grafana monitoring.

**Project status:** runnable locally; AWS and Kubernetes cloud deployment are optional follow-up exercises. No cloud deployment is claimed as completed.

## Preview

The local dashboard shows service health, request counts, deployment cards, CPU and memory indicators, and a deployment-region panel. The React frontend fetches status and summary data from Express every 10 seconds. Without the API it remains visible and reports the API as unavailable.

Textual layout:

```text
┌ clouddeploy / workspace                         Development ┐
│ Good morning, Mayank                    [Refresh data]       │
│ ✓ Everything is running smoothly                              │
│ Requests served │ Deployments │ CPU usage │ Memory usage     │
│ Service activity: Frontend / Backend API     Deployment region│
└───────────────────────────────────────────────────────────────┘
```

## Architecture

```text
Browser :8080
   │
   ▼
React static build (Nginx) ── /api/* and /health/* ──► Express API :4000
                                                         ├─ /health/live, /health/ready
                                                         └─ /metrics (Prometheus)

Docker Compose: web + api (+ optional Prometheus :9090 and Grafana :3000)
Kubernetes: web/API Deployments + Services + probes + resource bounds + API HPA
GitHub Actions: validate/build on PR → push tagged images to Amazon ECR on main/version tags
AWS exercise: ECR image registry + EKS Kubernetes cluster (optional)
```

The API's summary figures and region are illustrative demo data, not measurements of a real AWS account. Prometheus metrics are emitted by the API process.

## Prerequisites

- Docker Desktop (or Docker Engine) with Docker Compose v2
- Git and a GitHub account for the optional workflow
- Node.js 22 and npm if running services outside containers
- For the AWS exercise only: an AWS account, AWS CLI v2, `kubectl`, an EKS-capable IAM identity, and permission to create ECR repositories and an EKS cluster

## Run locally with Compose

From the repository root:

```bash
docker compose up --build
```

Open [http://localhost:8080](http://localhost:8080) for the dashboard and [http://localhost:4000/api/status](http://localhost:4000/api/status) for the API response. Stop with `Ctrl+C`; remove containers with `docker compose down`.

To start monitoring too:

```bash
docker compose --profile monitoring up --build
```

Prometheus: [http://localhost:9090](http://localhost:9090). Grafana: [http://localhost:3000](http://localhost:3000), user `admin`, password `change-me-local` by default. Set `GRAFANA_PASSWORD` in your shell or a local `.env` file (copy `.env.example`) before starting Grafana. Change the local sample password for private environments.

### Run without Docker

Terminal 1:

```bash
cd backend
npm install
npm run dev
```

Terminal 2:

```bash
cd frontend
npm install
npm run dev
```

Vite serves the UI on port 5173. In this mode set `VITE_API_URL=http://localhost:4000/api` before starting Vite if the browser's cross-origin setup requires it; the API enables CORS for local development.

## Kubernetes (local cluster or EKS)

The manifests use placeholder image names. Build and push the API and web images to a registry accessible by your cluster, then substitute the image URIs. Configure a working metrics-server so the HPA can read CPU utilization.

For a local cluster such as kind or minikube, build/load the images into its runtime and use image references it can resolve. Then apply namespace/config, edited deployments, and the HPA:

```bash
kubectl apply -f k8s/namespace.yaml
kubectl apply -f k8s/config.yaml
# Replace CLOUDDEPLOY_API_IMAGE and CLOUDDEPLOY_WEB_IMAGE in k8s/api.yaml and k8s/web.yaml first.
kubectl apply -f k8s/api.yaml -f k8s/web.yaml -f k8s/hpa.yaml
kubectl -n clouddeploy get pods,services,hpa
kubectl -n clouddeploy rollout status deployment/api
kubectl -n clouddeploy rollout status deployment/web
kubectl -n clouddeploy port-forward service/web 8080:80
```

Open [http://localhost:8080](http://localhost:8080). `k8s/config.yaml` includes an illustrative Secret template. Replace `API_TOKEN` with a real value only if you extend the app to use it; preferably create the Secret directly with `kubectl create secret` and do not commit real values. The current starter API does not need a token.

## AWS setup and deployment exercise

This repository gives you a reproducible ECR + EKS path. AWS resources can incur charges; check current AWS pricing and clean up the cluster and repositories after practice.

1. Choose a region and create two private ECR repositories named `clouddeploy-api` and `clouddeploy-web` (or use your preferred names). Configure AWS CLI credentials with an IAM identity limited to the required ECR/EKS actions.
2. Build and push images using the ECR login instructions shown by the AWS console, or let the GitHub Actions workflow publish them after completing the next section. The resulting URI format is `<account-id>.dkr.ecr.<region>.amazonaws.com/<repository>:<tag>`.
3. Create an EKS cluster named `clouddeploy` using the AWS console or `eksctl`, with a small worker-node group suitable for practice. Install/configure metrics-server and ensure worker nodes can pull from your ECR repositories.
4. Set `AWS_REGION`, `AWS_ACCOUNT_ID`, and the two workflow credentials as described below. Push to `main` to publish `latest`, or push a version tag such as `v1.0.0` to publish the commit SHA image. Wait for the workflow to finish.
5. From a machine with AWS CLI and kubectl configured, deploy the image:

```bash
bash scripts/deploy-k8s.sh <region> \
  <account-id>.dkr.ecr.<region>.amazonaws.com/clouddeploy-api:<tag> \
  <account-id>.dkr.ecr.<region>.amazonaws.com/clouddeploy-web:<tag>
```

The helper updates kubeconfig for the `clouddeploy` EKS cluster, applies manifests, substitutes image URIs, and waits for rollouts. The `web` Service is `NodePort`; for a simple first check use `kubectl -n clouddeploy port-forward service/web 8080:80`. For a public production endpoint, add an ingress controller or AWS Load Balancer Controller and appropriate DNS/TLS configuration.

### GitHub Actions configuration

Under **Settings → Secrets and variables → Actions**, add:

- Repository variables: `AWS_REGION`, `AWS_ACCOUNT_ID`
- Repository secrets: `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`

Use a dedicated IAM user with narrowly scoped ECR push permissions for these repositories. For a stronger setup, replace long-lived keys with GitHub OIDC and an AWS IAM role trust policy. The workflow currently uses access-key secrets for simpler student setup. The workflow only publishes on pushes to `main` and version tags; pull requests build and validate without AWS credentials.

## Validation commands

```bash
# Check endpoint responses after Compose is up
curl -fsS http://localhost:4000/health/live
curl -fsS http://localhost:4000/health/ready
curl -fsS http://localhost:4000/api/status
curl -fsS http://localhost:4000/metrics | head

# Inspect local services
docker compose ps
docker compose logs --tail=100 api web

# Inspect Kubernetes resources and autoscaler
kubectl -n clouddeploy get deployments,pods,services,hpa
kubectl -n clouddeploy describe hpa api
```

## Troubleshooting

- **Dashboard says API unavailable:** check `docker compose ps` and `docker compose logs api`; wait for the API health check. Verify port 4000 is free.
- **Frontend build succeeds but browser is blank:** inspect the browser console and frontend logs. Rebuild after source changes with `docker compose up --build`.
- **ECR image pull fails (`ImagePullBackOff`):** confirm the image URI/tag and region, verify worker-node ECR pull permissions, and check pod events with `kubectl -n clouddeploy describe pod <pod>`.
- **Pods remain unready:** inspect logs and probes with `kubectl -n clouddeploy logs deployment/api` and `kubectl -n clouddeploy describe deployment/api`. The API readiness endpoint is `/health/ready`; web listens on 8080 in the container.
- **HPA shows `<unknown>`:** install/repair metrics-server and wait for metrics, then inspect `kubectl top pods -n clouddeploy`.
- **Prometheus has no API target:** in Compose, ensure the monitoring profile is enabled. The scrape target is `api:4000` on the Compose network. In Kubernetes, this repository includes Prometheus scrape annotations, but a cluster Prometheus operator/discovery configuration is not installed by these manifests.
- **AWS workflow cannot assume/push:** verify repository variables/secrets, IAM ECR permissions, the region and account ID, and that ECR repositories exist.

## Portfolio notes

Describe this honestly as a locally runnable project until you complete the cloud exercise. Once you deploy it yourself, add the date, AWS region, a screenshot, and the exact services you operated. Do not list secrets or claim uptime/performance results based on the illustrative dashboard values.

