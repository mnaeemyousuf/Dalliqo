# Scalability strategy

## 1. Principles

* **Stateless API instances.** No session or tenant state lives in process memory except short caches. Any
  instance can serve any request, so capacity grows by adding instances behind the load balancer.
* **MongoDB is the only shared state**: data, sessions, job leases, usage counters, shared rate-limit buckets,
  Socket.IO relay. Scale it vertically (Atlas tier) and with indexes first; shard only when one tenant or the
  total working set outgrows a replica set.
* Measure before optimising; numbers below are measured, not estimated.

## 2. What makes multi-instance safe (implemented)

| Concern | Mechanism | Setting |
| --- | --- | --- |
| Background jobs run once | MongoDB lease per job (`jobLocks`) | `JOBS_ENABLED=true` on every instance |
| Rate limits hold across instances | `MongoRateStore` for sign-in, sign-up, reset, public forms, AI | `RATE_LIMIT_STORE=mongo` |
| Realtime events reach sockets on other instances | `@socket.io/mongo-adapter` over a TTL collection | `SOCKET_ADAPTER=mongo` (replica set required) |
| Plans / licences / flags / staff roles | Per-instance cache, `PLATFORM_CACHE_MS` (30 s) | lower for faster propagation |
| Usage counters | Batched in memory, upserted every 10 s, flushed on shutdown | — |
| Health | `/api/health` (liveness), `/api/health/ready` (DB ping ≤ 2 s) | Render `healthCheckPath` |
| Graceful shutdown | Stop jobs → close sockets → drain HTTP → flush usage → close DB (15 s cap) | SIGTERM |
| DB connections | `maxPoolSize` per instance | `MONGO_MAX_POOL_SIZE` (50); keep instances × pool below the Atlas tier limit |

## 3. Measured capacity (load test)

`npm run loadtest -w @recrm/server` — 20 tenants × (40 clients, 20 properties); virtual users sign in as random
tenants and run a mix: client list 30 %, property list 20 %, client detail 15 %, dashboard 10 %, `/auth/me` 10 %,
search 10 %, create note 5 %. Every client list is checked for records of other tenants.

Environment: **one** compiled API process, in-memory MongoDB replica set and the load generator all on one laptop
(Intel i7-8665U 1.9 GHz, 4 cores / 8 threads, 17 GB, Windows, Node 24). Rate limits off (they are tested
separately). Run on 2 Dec 2026; raw output in [docs/qa/load-results.json](../qa/load-results.json).

| Concurrent users | Requests (20 s) | Throughput | p50 | p95 | p99 | Errors |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 1,838 | 92 req/s | 103 ms | 164 ms | 219 ms | 0 % |
| 25 | 2,005 | 100 req/s | 242 ms | 355 ms | 422 ms | 0 % |
| 50 | 1,761 | 88 req/s | 554 ms | 789 ms | 1,088 ms | 0 % |
| 100 | 1,814 | 91 req/s | 1,043 ms | 1,903 ms | 2,462 ms | 0 % |
| 200 | 1,777 | 89 req/s | 2,101 ms | 3,826 ms | 5,738 ms | 0 % |

Cross-tenant leaks: **0** in 9,195 requests. No request failed at 200 concurrent users; latency grows linearly
with queueing because one process saturates at ~90–100 req/s on this CPU.

**Profile** (CPU profile of the API process during the 25-user stage): the process was busy 97 % of the time at
≈ 13.6 ms CPU per request, spread over MongoDB driver work (BSON (de)serialisation, query execution, socket
writes), Express/JSON serialisation and the per-request auth checks. One hotspot was found and fixed: the JWT
library tried to parse the secret as a public key on every call (an exception and stack trace per request);
the secret is now a cached `KeyObject`.

**Reading the numbers.** These are lower bounds: the laptop CPU (15 W, 1.9 GHz) ran the database and the load
generator on the same cores. A Render Standard instance (1 CPU) talking to Atlas should land in the same order
of magnitude per instance; throughput scales with instances because nothing is shared in process. Re-run the
same script against staging with `LOAD_BASE_URL=https://… npm run loadtest -w @recrm/server` before a launch.

## 4. Capacity planning rule of thumb

* Plan **≈ 80 req/s per API instance** at p95 < 400 ms (≈ 25 concurrent active users each issuing a request
  every ~300 ms). Typical CRM use is far lighter (one request every few seconds per active user), so one instance
  serves a few hundred concurrently active users.
* Keep CPU < 70 % (autoscaling target in `render.yaml`), minimum 2 instances for availability.
* Atlas: M10 for launch (1,500 connections → up to ~25 instances at pool 50), M30+ when the working set
  exceeds RAM or p95 of queries exceeds 50 ms in the Atlas profiler.

## 5. Caching

| Cache | Scope | TTL / invalidation |
| --- | --- | --- |
| Plans, effective licence, tenant status | per instance | 30 s; invalidated on the instance that made the change |
| Feature flags, platform staff roles | per instance | 30 s |
| Tenant by subdomain / custom domain | per instance | refreshed on change and periodically |
| Dashboard summary | per tenant, in process | short TTL, invalidated by domain events |
| Static web assets | browser/CDN | hashed files `immutable, 1 year`; `index.html` no-cache |

A shared cache (Redis) is **not** needed at current scale; introduce it when cross-instance invalidation within
30 s becomes a product requirement or for the API rate ceiling across instances.

## 6. Next steps when growth demands (not built yet)

1. Read-heavy reports → Atlas analytics node / secondary reads for exports.
2. Very large tenants → move to a dedicated cluster (the code is single-tenant-safe; a router by `businessId`
   would pick the connection).
3. Heavy async work (bulk imports, campaign sends) → a separate worker service reading a queue collection, so
   web instances stay responsive.
4. Static web app on a CDN (Render static site or Cloudflare) in front of the API.
5. Further per-request savings: cache the session + membership check for a few seconds (needs care: revocation
   latency), project only needed fields in list endpoints.
