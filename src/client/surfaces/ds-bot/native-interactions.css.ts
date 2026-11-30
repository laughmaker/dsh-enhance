import { css as annotationToolbarCss } from '../../styles/toolbar.ts'

export const css = annotationToolbarCss + String.raw`
/* DS Bot supplies the shared annotation palette through its own theme tokens. */
:is(.ds-annotation-editor, .ds-annotation-tray, .dsh-enhance-tray__list) {
  --dsw-alias-bg-layer-1: var(--bt-card);
  --dsw-alias-bg-layer-2: var(--bt-bubble, var(--bt-card));
  --dsw-alias-border-l3: var(--bt-line-2);
  --dsw-alias-label-primary: var(--bt-ink);
  --dsw-alias-label-primary-foreground: var(--bt-main, var(--bt-card));
  --dsw-alias-label-secondary: color-mix(in srgb, var(--bt-ink) 73%, var(--bt-card));
  --dsw-alias-label-tertiary: color-mix(in srgb, var(--bt-ink) 55%, var(--bt-card));
  --dsw-alias-interactive-bg-hover: var(--bt-hover);
  --dsw-alias-state-business-primary: var(--bt-accent);
  -webkit-app-region: no-drag;
}
body[data-ds-dark-theme] :is(.ds-annotation-editor, .ds-annotation-tray, .dsh-enhance-tray__list) {
  --dsw-alias-bg-layer-1: color-mix(in srgb, var(--bt-card) 98%, var(--bt-ink));
  --dsw-alias-bg-layer-2: color-mix(in srgb, var(--bt-card) 94%, var(--bt-ink));
}
.dsb-composer[data-bt-composer]:has(> .ds-annotation-tray) { padding-top: 40px !important; }
.dsh-enhance-tray__list { position: fixed; }
.ds-annotation-editor .dsh-enhance-popover__confirm {
  background: #fff;
  color: #000;
}
.ds-annotation-status { padding: 0 14px 8px; color: var(--bt-danger); }
.ds-annotation-status:empty { display: none; }
.dsb-composer-trailing:has(> .ds-annotation-send) > .dsb-send:disabled { display: none !important; }
.ds-annotation-pins { pointer-events: none; }
.ds-annotation-pins > .dsh-enhance-badge {
  position: fixed;
  z-index: 8;
  pointer-events: auto;
  -webkit-app-region: no-drag;
}
::highlight(ds-enhance-editing) { background-color: rgb(59 130 246 / 32%); color: inherit; }
body[data-ds-dark-theme] ::highlight(ds-enhance-editing) { background-color: rgb(96 165 250 / 34%); color: inherit; }
::highlight(ds-enhance-annotated) { background-color: rgb(247 173 49 / 46%); color: inherit; }
body[data-ds-dark-theme] ::highlight(ds-enhance-annotated) { background-color: rgb(247 173 49 / 34%); color: inherit; }
[data-ds-annotation-print] {
  --ds-annotation-print-size: var(--bt-chat-size, 14px);
  --dsw-alias-label-caption: var(--bt-ink-3);
  --dsw-alias-label-secondary: var(--bt-ink-2);
  --dsw-alias-label-primary: var(--bt-ink);
  font-size: 0 !important;
  line-height: 0;
  white-space: normal;
  user-select: none;
}
.ds-annotation-print {
  user-select: text;
  display: block;
  font-size: var(--ds-annotation-print-size);
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.ds-annotation-print .dsh-enhance-anno + .dsh-enhance-anno { margin-top: 10px; }
.ds-native-footer-shortcuts { display: contents; }
[data-ds-bot-enhance-open-artifact], [data-ds-bot-enhance-skills-manager] { -webkit-app-region: no-drag; }
.dsh-file-menu { -webkit-app-region: no-drag; }
.bt-panel[data-view="details"] > .bt-panel-view:has(> .bt-drawer-top [data-info-row="settings"]) > .bt-drawer-id > .bt-mark > .bt-mark[data-shape="image"] > .bt-mark-img {
  box-shadow: none;
}
.bt-drawer-top:popover-open .ds-native-conversation-actions { min-width: 0; }
`
