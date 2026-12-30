# Installation and Development

This project uses npm as its package manager. Run `npm ci` (or `npm install`) to install dependencies.

From there, you can run the package.json scripts:

- Run tests with `npm run test`
- Lint with `npm run lint`
- Reformat with `npm run format:write`
- `npm run dev` to start the development build of the plugin. (More on this below)
- `npm run build` to bundle the build for release

### Installing the plugin

Follow the [obsidian documentation](https://docs.obsidian.md/Plugins/Getting+started/Build+a+plugin) for how to install a plugin in development.

Effectively, you'll need to move this repository into your `.obsidian/plugins` folder, and then run the `npm run dev` command. From there, you'll need to enable the plugin. Additionally, it's recommended to install the hot-reload plugin so you don't need to reload or toggle the plugin to see updates.

### Notes for maintainers on how to release

1. Get the change to the main branch.
2. Run `.github/workflows/version-bump.yml` (or `./version-bump.sh` locally). It bumps the version across `package.json`, `package-lock.json`, `manifest.json`, and `versions.json`, creates a tag, and triggers the attested GitHub Release workflow.

## Running the web app

The standalone web harness now lives in [adrianlyjak/open-tts](https://github.com/adrianlyjak/open-tts).