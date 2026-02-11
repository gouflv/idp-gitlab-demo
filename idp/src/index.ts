import express, { type Request, type Response } from "express";
import Provider from "oidc-provider";

type DemoUser = {
  accountId: string;
  username: string;
  password: string;
  name: string;
  email: string;
};

const demoUsers: DemoUser[] = [
  {
    accountId: "u-demo-001",
    username: "demo",
    password: "demo123",
    name: "Demo User",
    email: "demo@example.com",
  },
];

const issuer = process.env.ISSUER ?? "https://idp.test";
const port = Number(process.env.PORT ?? 3000);
const clientId = process.env.OIDC_CLIENT_ID ?? "gitlab";
const clientSecret = process.env.OIDC_CLIENT_SECRET ?? "gitlab-secret-change-me";
const clientRedirectUri =
  process.env.OIDC_CLIENT_REDIRECT_URI ??
  "https://gitlab.test/users/auth/openid_connect/callback";
const cookieKeys =
  process.env.COOKIE_KEYS?.split(",").map((item) => item.trim()).filter(Boolean) ?? [
    "dev-cookie-key-1-change-me",
    "dev-cookie-key-2-change-me",
  ];

const userByUsername = (username: string): DemoUser | undefined =>
  demoUsers.find((user) => user.username === username);

const userByAccountId = (accountId: string): DemoUser | undefined =>
  demoUsers.find((user) => user.accountId === accountId);

const escapeHtml = (input: string): string =>
  input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const page = (title: string, content: string): string => `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <style>
    :root {
      color-scheme: light;
      font-family: "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif;
      --bg: #f4f6fb;
      --card: #ffffff;
      --text: #1f2937;
      --muted: #6b7280;
      --primary: #1458d6;
      --danger: #c62828;
      --line: #e5e7eb;
    }
    body {
      margin: 0;
      background: radial-gradient(circle at top left, #ecf2ff 0%, var(--bg) 45%, #f8fafc 100%);
      color: var(--text);
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
      box-sizing: border-box;
    }
    .card {
      width: 100%;
      max-width: 460px;
      background: var(--card);
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 24px;
      box-sizing: border-box;
      box-shadow: 0 14px 42px rgba(17, 24, 39, 0.1);
    }
    h1 {
      font-size: 20px;
      margin: 0 0 10px 0;
    }
    p {
      margin: 0 0 12px 0;
      color: var(--muted);
      line-height: 1.5;
    }
    label {
      display: block;
      margin: 12px 0 6px 0;
      font-size: 13px;
      color: var(--muted);
    }
    input {
      width: 100%;
      height: 40px;
      border: 1px solid var(--line);
      border-radius: 9px;
      padding: 0 10px;
      box-sizing: border-box;
      font-size: 14px;
      color: var(--text);
      outline: none;
    }
    input:focus {
      border-color: var(--primary);
      box-shadow: 0 0 0 2px rgba(20, 88, 214, 0.15);
    }
    .actions {
      display: flex;
      gap: 10px;
      margin-top: 16px;
    }
    button {
      height: 40px;
      border: 0;
      border-radius: 9px;
      cursor: pointer;
      font-size: 14px;
      padding: 0 14px;
    }
    .primary {
      background: var(--primary);
      color: white;
      flex: 1;
    }
    .secondary {
      background: #eef2ff;
      color: #334155;
    }
    .error {
      margin-top: 10px;
      color: var(--danger);
      font-size: 13px;
    }
    code {
      background: #f3f4f6;
      border-radius: 5px;
      padding: 1px 5px;
      color: #111827;
    }
  </style>
</head>
<body>
  <main class="card">
    ${content}
  </main>
</body>
</html>`;

const loginPage = (uid: string, client: string, errorMessage?: string): string =>
  page(
    "IDP 登录",
    `
      <h1>统一登录（IDP）</h1>
      <p>客户端：<code>${escapeHtml(client)}</code></p>
      <form method="post" action="/interaction/${escapeHtml(uid)}/login">
        <label for="username">用户名</label>
        <input id="username" name="username" value="demo" autocomplete="username" required />
        <label for="password">密码</label>
        <input id="password" name="password" type="password" value="demo123" autocomplete="current-password" required />
        <div class="actions">
          <button class="primary" type="submit">登录并继续</button>
          <button class="secondary" type="submit" formaction="/interaction/${escapeHtml(uid)}/abort">取消</button>
        </div>
      </form>
      <p style="margin-top: 16px;">示例账号：<code>demo / demo123</code></p>
      ${errorMessage ? `<div class="error">${escapeHtml(errorMessage)}</div>` : ""}
    `,
  );

const consentPage = (uid: string, client: string): string =>
  page(
    "授权确认",
    `
      <h1>授权确认</h1>
      <p>客户端 <code>${escapeHtml(client)}</code> 正在请求你的身份信息。</p>
      <form method="post" action="/interaction/${escapeHtml(uid)}/confirm">
        <div class="actions">
          <button class="primary" type="submit">同意并继续</button>
          <button class="secondary" type="submit" formaction="/interaction/${escapeHtml(uid)}/abort">拒绝</button>
        </div>
      </form>
    `,
  );

const configuration = {
  clients: [
    {
      client_id: clientId,
      client_secret: clientSecret,
      grant_types: ["authorization_code"],
      response_types: ["code"],
      redirect_uris: [clientRedirectUri],
      token_endpoint_auth_method: "client_secret_basic",
    },
  ],
  claims: {
    openid: ["sub"],
    profile: ["name", "preferred_username"],
    email: ["email", "email_verified"],
  },
  cookies: {
    keys: cookieKeys,
  },
  features: {
    devInteractions: { enabled: false },
    introspection: { enabled: true },
    revocation: { enabled: true },
  },
  pkce: {
    methods: ["S256"],
    required: () => true,
  },
  interactions: {
    url: (_ctx: unknown, interaction: { uid: string }) => `/interaction/${interaction.uid}`,
  },
  findAccount: async (_ctx: unknown, sub: string) => {
    const user = userByAccountId(sub);
    if (!user) {
      return undefined;
    }

    return {
      accountId: user.accountId,
      claims: async () => ({
        sub: user.accountId,
        name: user.name,
        preferred_username: user.username,
        email: user.email,
        email_verified: true,
      }),
    };
  },
};

const oidc = new Provider(issuer, configuration);
oidc.proxy = true;

const app = express();
app.set("trust proxy", 1);
app.use(express.urlencoded({ extended: false }));

app.get("/health", (_req: Request, res: Response) => {
  res.json({ status: "ok", issuer });
});

app.get("/", (_req: Request, res: Response) => {
  res.redirect("/.well-known/openid-configuration");
});

app.get("/login", (_req: Request, res: Response) => {
  res.status(200).send(
    page(
      "IDP 登录入口",
      `
        <h1>IDP 已就绪</h1>
        <p>这是基础登录能力入口，实际 OIDC 登录页会在授权流程中自动打开。</p>
        <p>示例账号：<code>demo / demo123</code></p>
      `,
    ),
  );
});

app.get("/interaction/:uid", async (req: Request, res: Response, next) => {
  try {
    const interaction = await oidc.interactionDetails(req, res);
    const client = String(interaction.params.client_id ?? "unknown-client");

    if (interaction.prompt.name === "login") {
      const errorMessage = typeof req.query.error === "string" ? req.query.error : undefined;
      res.status(200).send(loginPage(interaction.uid, client, errorMessage));
      return;
    }

    if (interaction.prompt.name === "consent") {
      res.status(200).send(consentPage(interaction.uid, client));
      return;
    }

    res.status(400).send(`Unsupported prompt: ${escapeHtml(interaction.prompt.name)}`);
  } catch (error) {
    next(error);
  }
});

app.post("/interaction/:uid/login", async (req: Request, res: Response, next) => {
  try {
    const interaction = await oidc.interactionDetails(req, res);
    if (interaction.prompt.name !== "login") {
      res.status(400).send("Current interaction does not accept login.");
      return;
    }

    const username = String(req.body.username ?? "");
    const password = String(req.body.password ?? "");
    const user = userByUsername(username);

    if (!user || user.password !== password) {
      const client = String(interaction.params.client_id ?? "unknown-client");
      res.status(401).send(loginPage(interaction.uid, client, "用户名或密码错误"));
      return;
    }

    const result = {
      login: {
        accountId: user.accountId,
        remember: true,
        ts: Math.floor(Date.now() / 1000),
      },
    };

    await oidc.interactionFinished(req, res, result, {
      mergeWithLastSubmission: false,
    });
  } catch (error) {
    next(error);
  }
});

app.post("/interaction/:uid/confirm", async (req: Request, res: Response, next) => {
  try {
    const interaction = await oidc.interactionDetails(req, res);
    if (interaction.prompt.name !== "consent") {
      res.status(400).send("Current interaction does not accept consent.");
      return;
    }

    const details = interaction.prompt.details as {
      missingOIDCScope?: string[];
      missingOIDCClaims?: string[];
      missingResourceScopes?: Record<string, string[]>;
    };

    const accountId = interaction.session?.accountId;
    if (!accountId) {
      res.status(400).send("No active account session.");
      return;
    }

    let grant = interaction.grantId
      ? await oidc.Grant.find(interaction.grantId)
      : new oidc.Grant({ accountId, clientId: String(interaction.params.client_id) });

    if (!grant) {
      grant = new oidc.Grant({ accountId, clientId: String(interaction.params.client_id) });
    }

    if (details.missingOIDCScope?.length) {
      grant.addOIDCScope(details.missingOIDCScope.join(" "));
    }
    if (details.missingOIDCClaims?.length) {
      grant.addOIDCClaims(details.missingOIDCClaims);
    }
    if (details.missingResourceScopes) {
      for (const [resource, scopes] of Object.entries(details.missingResourceScopes)) {
        grant.addResourceScope(resource, scopes.join(" "));
      }
    }

    const grantId = await grant.save();
    const consent: { grantId?: string } = {};
    if (!interaction.grantId) {
      consent.grantId = grantId;
    }

    await oidc.interactionFinished(req, res, { consent }, { mergeWithLastSubmission: true });
  } catch (error) {
    next(error);
  }
});

app.post("/interaction/:uid/abort", async (req: Request, res: Response, next) => {
  try {
    await oidc.interactionFinished(
      req,
      res,
      {
        error: "access_denied",
        error_description: "End-user denied the authorization request.",
      },
      { mergeWithLastSubmission: false },
    );
  } catch (error) {
    next(error);
  }
});

app.use(oidc.callback());

app.use((error: unknown, _req: Request, res: Response, _next: () => void) => {
  console.error("[idp] request failed:", error);
  res.status(500).send("Internal Server Error");
});

app.listen(port, () => {
  console.log(`[idp] issuer=${issuer}`);
  console.log(`[idp] listening on :${port}`);
  console.log(`[idp] demo user: demo / demo123`);
  console.log(`[idp] client: ${clientId} -> ${clientRedirectUri}`);
});
