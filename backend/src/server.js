import express from 'express';
import cors from 'cors';
import client from 'prom-client';

const app = express();
const port = Number(process.env.PORT || 4000);
const serviceName = process.env.SERVICE_NAME || 'CloudDeploy API';
const startedAt = new Date();
app.use(cors());
app.use(express.json());

const registry = new client.Registry();
client.collectDefaultMetrics({ register: registry, prefix: 'clouddeploy_' });
const requests = new client.Counter({ name: 'clouddeploy_http_requests_total', help: 'HTTP requests by method, route, and status', labelNames: ['method', 'route', 'status'] });
const latency = new client.Histogram({ name: 'clouddeploy_http_request_duration_seconds', help: 'HTTP request duration in seconds', labelNames: ['method', 'route'], buckets: [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5] });
registry.registerMetric(requests); registry.registerMetric(latency);
app.use((req, res, next) => { const end = latency.startTimer({ method: req.method, route: req.path }); res.on('finish', () => { end(); requests.inc({ method: req.method, route: req.path, status: String(res.statusCode) }); }); next(); });

app.get('/health/live', (_req, res) => res.json({ status: 'alive' }));
app.get('/health/ready', (_req, res) => res.json({ status: 'ready', service: serviceName }));
app.get('/api/status', (_req, res) => res.json({ service: serviceName, status: 'operational', version: process.env.APP_VERSION || '1.0.0', environment: process.env.NODE_ENV || 'development', uptimeSeconds: Math.floor(process.uptime()), startedAt: startedAt.toISOString(), checkedAt: new Date().toISOString() }));
app.get('/api/summary', (_req, res) => res.json({ requestsServed: Math.round(process.uptime() * 2), activeDeployments: 2, cpu: Math.min(92, 18 + Math.round(Math.random() * 24)), memory: Math.min(88, 36 + Math.round(Math.random() * 18)), region: process.env.DEPLOY_REGION || 'local' }));
app.get('/metrics', async (_req, res) => { res.set('Content-Type', registry.contentType); res.end(await registry.metrics()); });
app.use((_req, res) => res.status(404).json({ error: 'Not found' }));
app.listen(port, '0.0.0.0', () => console.log(`${serviceName} listening on ${port}`));
