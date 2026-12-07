#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 3 ]]; then
  echo "Usage: $0 <aws-region> <api-image-uri> <web-image-uri>" >&2
  exit 2
fi

AWS_REGION="$1"
API_IMAGE="$2"
WEB_IMAGE="$3"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

aws eks update-kubeconfig --region "$AWS_REGION" --name clouddeploy
kubectl apply -f "$ROOT/k8s/namespace.yaml"
kubectl apply -f "$ROOT/k8s/config.yaml"
sed "s|CLOUDDEPLOY_API_IMAGE|$API_IMAGE|g" "$ROOT/k8s/api.yaml" > "$TMP_DIR/api.yaml"
sed "s|CLOUDDEPLOY_WEB_IMAGE|$WEB_IMAGE|g" "$ROOT/k8s/web.yaml" > "$TMP_DIR/web.yaml"
kubectl apply -f "$TMP_DIR/api.yaml"
kubectl apply -f "$TMP_DIR/web.yaml"
kubectl apply -f "$ROOT/k8s/hpa.yaml"
kubectl -n clouddeploy rollout status deployment/api --timeout=180s
kubectl -n clouddeploy rollout status deployment/web --timeout=180s
kubectl -n clouddeploy get deployments,services,hpa
echo "Web NodePort is exposed on worker nodes. For a quick test, run: kubectl -n clouddeploy port-forward service/web 8080:80"
