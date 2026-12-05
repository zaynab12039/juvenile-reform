# Renova on Kubernetes

The same three parts as `docker-compose.yml`, as Kubernetes objects in the `renova` namespace:

| File | What it creates |
|---|---|
| `postgres.yaml` | PostgreSQL 17 (StatefulSet) with a 2 GiB persistent volume, reachable only inside the cluster |
| `api.yaml` | The API (1 pod, see why below). An init container runs the migrations before the server starts |
| `web.yaml` | The web app on nginx, 2 pods |
| `hpa.yaml` | Autoscaling of the web pods, 2 to 5, on CPU |
| `network-policy.yaml` | Only the API can reach the database |
| `ingress.yaml` | Public entry at `http://renova.localhost` (web app, `/api`, and the RFID readers) |
| `config.yaml` | Settings that are not secret |
| `secret.example.yaml` | Example of the secrets. Never applied, never filled in Git |

Each pod has readiness and liveness probes (`/api/health` for the API, `pg_isready` for the
database), so Kubernetes restarts a stuck pod and only sends traffic to pods that are ready.

**Why one API pod:** live alerts (Server-Sent Events) are kept in the API's memory, so with two
pods an alert raised on one would not reach screens connected to the other. The web pods are
stateless and scale freely.

## Run it

Works on k3s, AKS, or the Kubernetes built into Docker Desktop. Commands from the repository root.

**1. Build the images** (on the machine running the cluster; for AKS push them to a registry and
set `images:` in `kustomization.yaml`):

```bash
docker build -t renova-api:latest ./workshops-backend
docker build -t renova-web:latest .
```

On k3s, import them: `docker save renova-api:latest renova-web:latest | sudo k3s ctr images import -`

**2. Create the namespace and the secrets** (values are never stored in Git):

```bash
kubectl apply -f k8s/namespace.yaml
kubectl -n renova create secret generic renova-secrets \
  --from-literal=DB_PASSWORD="$(openssl rand -hex 16)" \
  --from-literal=JWT_SECRET="$(openssl rand -hex 48)" \
  --from-literal=MEDICAL_ENCRYPTION_KEY="$(openssl rand -hex 32)" \
  --from-literal=SEED_PASSWORD='choose-a-demo-password'
```

**3. Deploy everything:**

```bash
kubectl apply -k k8s
kubectl -n renova get pods -w          # wait until db, api and web are Running and READY
```

**4. First time only, demo accounts and data:**

```bash
kubectl -n renova exec deploy/api -- npm run db:setup
```

**5. Open** http://renova.localhost (Docker Desktop and k3s on your PC). Without an ingress
controller: `kubectl -n renova port-forward svc/web 8080:80`, then http://localhost:8080.

## Useful commands

```bash
kubectl -n renova logs deploy/api -f                 # API logs
kubectl -n renova rollout restart deploy/api         # restart after a new image
kubectl -n renova get hpa                            # web autoscaling
kubectl delete -k k8s                                # remove the app (the database volume is kept)
```

## RFID readers

Point the ESP32 at the ingress: `API_BASE = "http://<cluster address>"`, the path stays
`/api/rfid/scan`. The device key does not change: it is stored (hashed) in the database.
