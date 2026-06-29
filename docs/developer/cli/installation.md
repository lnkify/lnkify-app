# Installing the CLI

The lnkify CLI is published to npm as [`lnkify`](https://www.npmjs.com/package/lnkify)
and ships a single `lnkify` binary.

## Requirements

- **Node.js >= 22**

Check your version with `node --version`.

## Install globally

::: code-group

```bash [npm]
npm install -g lnkify
```

```bash [pnpm]
pnpm add -g lnkify
```

```bash [yarn]
yarn global add lnkify
```

:::

Verify the install:

```bash
lnkify --version
lnkify --help
```

## Run without installing

Use `npx` to run the latest version on demand — handy for CI or one-off commands:

```bash
npx lnkify links list
```

## Upgrading

```bash
npm install -g lnkify@latest
```

The CLI follows [semantic versioning](https://semver.org/). See the
[CHANGELOG](https://github.com/lnkify/lnkify-cli/blob/main/CHANGELOG.md) for
what's new in each release.

## Next steps

Point the CLI at your server and authenticate.

Next: [Authentication](/developer/cli/authentication)
