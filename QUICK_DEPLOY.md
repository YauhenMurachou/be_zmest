# Deploy Zmest on Render and Neon

1. Merge the API changes, including [render.yaml](./render.yaml), into `be_zmest/main`.
2. Create a Free project in [Neon](https://console.neon.tech/) in Frankfurt.
   Select **Connect**, disable connection pooling and copy the direct PostgreSQL
   connection string for the empty database. Keep it private.
3. In [Render](https://dashboard.render.com/), choose **New → Blueprint**.
   Connect `YauhenMurachou/be_zmest` on `main` and use the root `render.yaml`.
   Confirm the plan shows one Free web service and no additional database.
4. Paste the connection string into `DATABASE_URL` when prompted. Apply the
   Blueprint. Render generates and stores `JWT_SECRET`. The start command
   runs migrations automatically. Your local accounts stay local.
5. Copy the assigned HTTPS service origin, without a trailing slash. Open
   `/health` on that origin and look for `"status":"ok"`. An unauthenticated
   request to `/api/auth/me` should return HTTP 401.
6. In the [Zmest frontend](https://github.com/YauhenMurachou/Zmest), save the
   origin as the Actions repository variable `REACT_APP_API_URL`. Set
   **Settings → Pages → Source** to **GitHub Actions**. Merge the frontend
   changes to `main`, or run **Deploy Zmest to GitHub Pages** on `main`.

See the [deployment guide](./DEPLOYMENT.md) for verification and troubleshooting.
