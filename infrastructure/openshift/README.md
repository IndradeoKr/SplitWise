# OpenShift Deployment Guide — Splitwise Clone

This directory contains production-ready OpenShift / Kubernetes Kustomize manifests engineered for OpenShift's default `restricted-v2` Security Context Constraints (SCC).

## Manifest Overview

| File | Resources | Description |
|---|---|---|
| `01-secrets-configmaps.yaml` | `Secret`, `ConfigMap` | Database & JWT credentials (`splitwise-secrets`) and application URLs/ports (`splitwise-config`) |
| `02-postgres.yaml` | `PersistentVolumeClaim`, `StatefulSet`, `Service` | PostgreSQL 15 (`quay.io/sclorg/postgresql-15-c9s`) with 5Gi RWO volume and `pg_isready` probes |
| `03-backend.yaml` | `Deployment`, `Service`, `Route` | NestJS REST API (2 replicas, `/api/docs` readiness/liveness probes, TLS edge termination) |
| `04-frontend.yaml` | `Deployment`, `Service`, `Route` | Next.js App Router UI (2 replicas, `/` probes, TLS edge termination) |
| `kustomization.yaml` | `Kustomization` | Bundles all manifests and centralizes image tag overrides |

## OpenShift `restricted-v2` SCC Compliance

All pod specifications comply with OpenShift's `restricted-v2` SCC without requiring elevated privileges or custom service accounts:
- **No hardcoded `runAsUser`**: Containers accept the arbitrary non-root UID injected by the OpenShift project namespace range.
- **Hardened container contexts**: `runAsNonRoot: true`, `allowPrivilegeEscalation: false`, `capabilities.drop: ["ALL"]`, and `seccompProfile.type: RuntimeDefault`.
- **SCLorg PostgreSQL**: Uses `quay.io/sclorg/postgresql-15-c9s:latest`, which natively supports arbitrary UIDs and group `0` (`root` GID) writable `/var/lib/pgsql/data`.

---

## Step-by-Step Deployment

### 1. Authenticate and Create Project

```bash
oc login https://api.cluster.example.com:6443
oc new-project splitwise --display-name="Splitwise Clone"
```

### 2. Configure Secrets and Cluster Route URLs

Before applying to a real cluster, update `01-secrets-configmaps.yaml`:
1. Set strong values for `POSTGRES_PASSWORD` and `JWT_SECRET` in `splitwise-secrets`.
2. Replace `apps.cluster.example.com` in `FRONTEND_URL` and `NEXT_PUBLIC_API_URL` inside `splitwise-config` with your OpenShift cluster's ingress subdomain (check via `oc get ingresses.config.openshift.io cluster -o jsonpath='{.spec.domain}'`).

> **Note on `NEXT_PUBLIC_API_URL`**: Because Next.js inlines `NEXT_PUBLIC_*` variables into client bundles at build time, pass `--build-arg NEXT_PUBLIC_API_URL=https://splitwise-backend-splitwise.<apps-domain>/api/v1` when building the frontend image.

### 3. Build and Push Images to OpenShift Internal Registry

Using OpenShift Binary Builds (`oc new-build` + `oc start-build`):

```bash
# Backend image build
oc new-build --name=splitwise-backend --binary --strategy=docker
oc start-build splitwise-backend --from-dir=../../backend --follow

# Frontend image build (pass public API route as build arg)
APPS_DOMAIN=$(oc get ingresses.config.openshift.io cluster -o jsonpath='{.spec.domain}')
oc new-build --name=splitwise-frontend --binary --strategy=docker \
  --build-arg NEXT_PUBLIC_API_URL="https://splitwise-backend-splitwise.${APPS_DOMAIN}/api/v1"
oc start-build splitwise-frontend --from-dir=../../frontend --follow
```

*(Alternatively, push pre-built images to Quay.io / Harbor and update the `images:` section in `kustomization.yaml`.)*

### 4. Apply Manifests with Kustomize

From the repository root (`C:\SplitWise`):

```bash
oc apply -k infrastructure/openshift/
```

### 5. Verify Rollout and Routes

```bash
# Watch pods reach Running / Ready state
oc get pods -w

# Verify database readiness
oc rollout status statefulset/postgres

# Verify backend and frontend deployments
oc rollout status deployment/splitwise-backend
oc rollout status deployment/splitwise-frontend

# Print public HTTPS Route URLs
oc get routes
```

---

## Health Checks & Troubleshooting

- **Backend probes**: `03-backend.yaml` probes `GET /api/docs` on port `4000` (Swagger UI endpoint; if a dedicated `/api/v1/health` controller is enabled, probes can also point to `/api/v1/health`).
- **Inspect logs**:
  ```bash
  oc logs -l app=splitwise-backend --tail=100 -f
  oc logs -l app=splitwise-frontend --tail=100 -f
  oc logs statefulset/postgres --tail=50
  ```
- **Run TypeORM migrations manually (if not auto-executed on container boot)**:
  ```bash
  oc exec deploy/splitwise-backend -- npm run migration:run
  ```
