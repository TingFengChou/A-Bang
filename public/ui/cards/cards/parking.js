// parking（parking_nearby，2026-11-29）：附近停車場的剩餘車位與收費；有空位的在前，已滿的變灰；每筆一個開車導航
import { h } from '../dom.js';
import { navButton } from '../actions.js';

export default {
  refreshSec: 60,
  title: (d, { t }) => t(d.vehicle === 'motor' ? 'parking.titleMotor' : 'parking.title'),
  body(d, { host, t }) {
    const motor = d.vehicle === 'motor';
    if (!d.lots?.length) return h('div', { class: 'ab-body' }, h('p', { class: 'ab-empty' }, t(d.noData ? 'parking.noData' : motor ? 'parking.emptyMotor' : 'parking.empty', { radius: d.radius ?? 600 })));
    const state = (l) => (l.available == null ? 'unknown' : l.full || l.available === 0 ? 'full' : 'ok');
    return h('div', { class: 'ab-body' },
      h('ul', { class: 'ab-list' }, d.lots.map((l) => {
        const st = state(l);
        return h('li', { class: st === 'full' ? 'ab-item off' : 'ab-item' },
          h('div', { class: 'ab-row' }, h('span', { class: 'ab-name' }, l.name), h('span', { class: 'ab-dist' }, t('common.meters', { n: l.distanceM }))),
          h('div', { class: 'ab-chips' },
            h('span', { class: st === 'ok' ? 'ab-chip ok' : st === 'full' ? 'ab-chip bad' : 'ab-chip' },
              st === 'ok' ? t('parking.left', { n: l.available }) : st === 'full' ? t('parking.full') : t('parking.unknown')),
            Number.isFinite(l.total) && h('span', { class: 'ab-chip' }, t('parking.total', { n: l.total }))),
          l.fare && h('div', { class: 'ab-sub' }, l.fare),
          h('div', { class: 'ab-actions' }, navButton(host, l.nav)));
      })),
      h('p', { class: 'ab-note' }, t(motor ? 'parking.noteMotor' : 'parking.note')));
  },
};
