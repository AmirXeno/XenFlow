// Render the built WebViews with deterministic demo telemetry and no native access.
const fs = require('node:fs'),
  path = require('node:path'),
  ts = require('typescript');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const source = fs.readFileSync('src/test/workspace-redesign.test.tsx', 'utf8');
const fixture = source.slice(source.indexOf('const SNAPSHOT:'), source.indexOf('describe('));
const code = ts.transpileModule(
  fs.readFileSync('src/types/index.ts', 'utf8') + '\n' + fixture + '\nexport {SNAPSHOT}',
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;
const config = {};
new Function('exports', code)(config);
const s = config.SNAPSHOT;
s.cpu.model = '12th Gen Intel Core i7-12700H';
s.cpu.logical_threads = 20;
s.cpu.physical_cores = 14;
s.cpu.per_core_usage = [22, 41, 12, 35, 48, 30, 58, 18, 0, 23, 54, 32, 55, 73, 30, 62, 81, 46, 74, 63];
s.gpus[0].name = 'NVIDIA GeForce RTX 4060 Laptop GPU';
const reading = (value) => ({ ...s.cpu.total_usage, value });
s.active_network_id = 'ethernet';
s.network_interfaces = ['Ethernet', 'VPN'].map((name, i) => ({
  id: name.toLowerCase(),
  name,
  interface_type: i ? 'Tunnel' : 'Ethernet',
  connected: true,
  download_bps: reading(i ? 1300000 : 4200000),
  upload_bps: reading(322000),
  total_downloaded_bytes: 71000000,
  total_uploaded_bytes: 9400000,
  utilization_pct: reading(4),
}));
s.system.ping_ms.updated_at_ms = s.timestamp_ms - 1000;
s.probe_method = 'ICMP';
s.probe_target = '1.1.1.1:443';
s.recent_history = Array.from({ length: 60 }, (_, i) => ({
  timestamp_ms: s.timestamp_ms - (59 - i) * 1000,
  network_id: 'ethernet',
  cpu_pct: 42 + 15 * Math.sin(i / 3) + 4 * Math.cos(i * 3),
  ram_pct: 59 + 2 * Math.cos(i / 4) + (i > 33 ? 5 : 0),
  gpu_pct: 26 + 8 * Math.sin(i / 2),
  net_down_bps: 1e6 * (1 + Math.sin(i / 3) ** 6 * 4 + (i % 7) * 0.14),
  net_up_bps: 220000,
  cpu_temp_c: 56,
  gpu_temp_c: 62,
}));
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    for (const language of ['en', 'fa']) {
      const page = await browser.newPage({
        viewport: { width: 380, height: 640 },
        reducedMotion: 'reduce',
      });
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      await page.route('http://preview.local/**', (route) => {
        const file = path.resolve('dist', '.' + new URL(route.request().url()).pathname);
        if (!file.startsWith(path.resolve('dist') + path.sep) || !fs.existsSync(file))
          return route.abort();
        return route.fulfill({ path: file });
      });
      const settings = {
        ...config.DEFAULT_SETTINGS,
        language,
        studio_theme: language === 'fa' ? 'light' : 'dark',
        demo_mode: true,
        keep_expanded: true,
        ping_enabled: true,
        scale: 1,
      };
      await page.addInitScript(
        ({ settings, layouts, profiles, s }) => {
          const callbacks = new Map();
          let id = 0;
          window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
          window.__TAURI_INTERNALS__ = {
            transformCallback: (cb) => {
              callbacks.set(++id, cb);
              return id;
            },
            unregisterCallback: (i) => callbacks.delete(i),
            invoke: async (cmd, args) =>
              ({
                'plugin:event|listen': 1,
                get_settings: location.search.includes('grip') ? {...settings,keep_expanded:false,auto_hide:true} : settings,
                get_snapshot: s,
                clean_ram: { trimmed_processes: 12, freed_bytes: 268435456, before_used_bytes: 8589934592, after_used_bytes: 8321499136 },
                list_layouts: layouts,
                list_profiles: profiles,
                get_monitors: [],
                get_recent_alerts: [],
                get_analytics_history: {
                  points: s.recent_history,
                  range: 'one_min',
                  summary: {
                    sample_count: 60,
                    avg_cpu_pct: 42,
                    max_cpu_pct: 66,
                    avg_ram_pct: 58,
                    max_ram_pct: 64,
                    avg_gpu_pct: 29,
                    max_gpu_pct: 45,
                    max_gpu_temp_c: 62,
                    max_cpu_temp_c: 56,
                    peak_net_down_bps: 5300000,
                    peak_net_up_bps: 320000,
                  },
                  history_enabled: true,
                  retention_hours: 24,
                },
                update_settings: args?.settings,
              })[cmd],
          };
        },
        { settings, layouts: config.DEFAULT_LAYOUTS, profiles: config.DEFAULT_PROFILES, s },
      );
      page.setDefaultTimeout(6000);
      const save = async (name) => {
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(300);
        await page.screenshot({
          path: 'docs/screens/' + name + '-' + language + '.png',
          omitBackground: true,
        });
      };
      await page.goto('http://preview.local/index.html');
      await page.getByTestId('expanded-dashboard').waitFor();
      await save('notch');
      for (const width of [320, 380]) {
        await page.setViewportSize({ width, height: 640 });
        const brush = page.locator('.ram-quick .ram-brush');
        await brush.click();
        await page.locator('.ram-quick .ram-question').waitFor();
        const fits = await page.locator('.nf-ram').evaluate(card => {
          const box = sel => card.querySelector(sel).getBoundingClientRect();
          const icon = box('.ram-brush'), pct = box('.nf-title b'), arrow = box('.nf-title svg:last-child');
          return card.scrollWidth <= card.clientWidth + 1 &&
            [pct, arrow].every(r => icon.right <= r.left + 1 || r.right <= icon.left + 1);
        });
        if (!fits) throw Error(language+' RAM overlap at '+width);
        await page.locator('.ram-quick .ram-question button').first().click();
        const bounds = await page.getByTestId('expanded-dashboard').boundingBox();
        if (bounds.width > width + 1 || bounds.x < -1)
          throw Error('Overflow ' + JSON.stringify(bounds));
      }
      await page.goto('http://preview.local/index.html?grip');
      const grip=page.getByTestId('edge-grip');
      await grip.waitFor();
      await grip.hover();
      await page.getByTestId('compact-notch').waitFor();
      await save('compact');
      await page.getByTestId('widget-ram_usage').click();
      await page.getByTestId('inspect-ram').waitFor();
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('http://preview.local/studio.html?tab=analytics');
      await page.getByTestId('hardware-topology-canvas').waitFor();
      await save('studio');
      for (const width of [1440, 1280, 1100, 1024, 960]) {
        await page.setViewportSize({width,height:720});
        await page.waitForTimeout(300);
        await page.locator('.ff-chart-tabs button').nth(1).click();
        const errors = await page.evaluate(() => {
          const failures = [];
          for (const selector of ['.ff-sensor-head', '.ff-sensor-body button', '.ff-chart-tabs button', '.ff-chart-stats', '.ff-chart .recharts-wrapper', '[data-testid=analytics-summary] .ws-tile']) {
            const nodes = [...document.querySelectorAll(selector)];
            if (!nodes.length) failures.push('missing '+selector);
            for (const n of nodes) {
              const card = n.closest('.ws-card').getBoundingClientRect();
              const r = n.getBoundingClientRect();
              if (r.x < card.x-1 || r.right > card.right+1 || r.y < card.y-1 || r.bottom > card.bottom+1) failures.push(selector+' outside '+JSON.stringify([r,card]));
            }
          }
          return failures;
        });
        if (errors.length) throw Error(language+' '+width+' '+errors.join('; '));
      }
      await page.setViewportSize({width:1280,height:800});
      for (const id of ['cpu', 'ram', 'gpu', 'storage', 'power', 'network'])
        await page.getByTestId('topology-node-' + id).click();
      await page.locator('[data-testid=hardware-topology-canvas] .nf-action').click();
      await page.getByTestId('inspect-network').waitFor();
      await save('network');
      await page.goto('http://preview.local/studio.html?tab=cpu');
      await page.getByTestId('inspect-cpu').waitFor();
      await page.setViewportSize({width:960,height:620});
      const rail=page.locator('.nf-inspect nav button');
      for(const [index,id] of ['cpu','ram','gpu','network','storage','power'].entries()){
        await rail.nth(index).focus();
        await page.keyboard.press('Enter');
        await page.getByTestId('inspect-'+id).waitFor();
        if (id === 'ram') {
          await page.locator('.ram-controls summary').click();
          await page.locator('#ram-exe').waitFor();
          if (await page.locator('.ram-controls').evaluate(el => el.scrollWidth > el.clientWidth + 1))
            throw Error(language+' RAM controls overflow');
          await save('ram');
          await page.locator('.ram-manual .ram-brush').click();
          await page.locator('.ram-manual .ram-yes').click();
          await page.locator('.ram-feedback').waitFor();
        }
      }
      if (errors.length) throw Error(errors.join('\n'));
      console.log(language, 'notch widths, topology, warm + cold Inspect passed');
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
