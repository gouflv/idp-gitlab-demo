# idp_gitlab_demo

## 目录

- `idp/`: Node.js + TypeScript 的 OIDC Provider 服务
- `docker-compose.yml`: GitLab 与 Caddy 编排
- `Caddyfile`: HTTPS 反向代理配置
- `data/`: 运行时数据目录（已被 `.gitignore` 忽略）

## 启动

```bash
docker compose up -d --build
```

## 访问

- GitLab: `https://gitlab.test`
- IDP Discovery: `https://idp.test/.well-known/openid-configuration`
- IDP 登录页入口: `https://idp.test/login`

## Hosts 配置（必需）

由于容器内 `*.localhost` 会解析到 `127.0.0.1/::1`，为了让 GitLab 容器能访问 IDP 的 OIDC discovery，本项目使用 `*.test` 域名。

在宿主机添加 hosts 记录：

```bash
sudo sh -c 'printf "127.0.0.1 gitlab.test idp.test\n" >> /etc/hosts'
```

## 根证书信任（宿主机浏览器）

`Caddyfile` 使用 `local_certs`，会生成本地 CA 根证书：
`./data/caddy/data/caddy/pki/authorities/local/root.crt`

如果浏览器提示证书不受信任，可执行：

### macOS（系统钥匙串）

```bash
sudo security add-trusted-cert -d -r trustRoot \
  -k /Library/Keychains/System.keychain \
  /Users/gouflv/Develops/chaoxing/devops/idp_gitlab_demo/data/caddy/data/caddy/pki/authorities/local/root.crt
```

## 修复 GitLab OIDC 证书校验失败（必需）

若点击 GitLab 的 IDP 登录出现：
`certificate verify failed (unable to get local issuer certificate)`，
需要把 Caddy 本地 CA 注入到 GitLab 信任目录：

```bash
mkdir -p ./data/gitlab/config/trusted-certs
cp ./data/caddy/data/caddy/pki/authorities/local/root.crt \
  ./data/gitlab/config/trusted-certs/caddy-local-ca.crt
docker compose restart gitlab
```

说明：

- GitLab 会在启动时加载 `/etc/gitlab/trusted-certs/*.crt`
- 如果你清空了 `./data/caddy`，Caddy CA 会重置，需要重新执行上述同步

## 获取 root 初始密码

```bash
docker exec -it gitlab grep 'Password:' /etc/gitlab/initial_root_password
```

## 模拟用户

- 用户名：`demo`
- 密码：`demo123`
