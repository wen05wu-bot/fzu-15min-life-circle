import { afterEach, describe, expect, it, vi } from 'vitest'
import { unpackDistances } from '../api'
import { meetingShare } from '../meeting-share'

afterEach(() => history.replaceState(null, '', '/'))

describe('迁移前的数据约定', () => {
  it('区分出发节点的零距离、不可达节点和可达节点', () => {
    expect([...unpackDistances([0, null, 5.25])]).toEqual([0, Infinity, 5.25])
  })

  it('还原包含 POI 起点和校门会合点的旧分享链接', () => {
    const oldPayload = [
      'gate',
      'all',
      '18:30',
      2,
      15,
      true,
      20,
      'fair',
      -1,
      [
        [1005, 'walk', 15, '18:10'],
        [5, 'bike', 25, ''],
      ],
    ]
    history.replaceState(
      null,
      '',
      '/#meeting?plan=' + encodeURIComponent(btoa(JSON.stringify(oldPayload))),
    )
    const toast = vi.fn()
    const service = meetingShare(
      {
        purposes: { gate: '校门集合' },
        strategies: { fair: '公平' },
        originById: (id) => ([5, 1005].includes(id) ? { id } : undefined),
      },
      toast,
    )
    const restored = service.restore()
    expect(restored.selected).toBe(-1)
    expect(restored.members).toEqual([
      { id: 1005, mode: 'walk', limit: 15, early: '18:10' },
      { id: 5, mode: 'bike', limit: 25, early: '' },
    ])
    expect(service.link(restored, { f: { id: -1 } })).toBe(location.href)
    expect(toast).not.toHaveBeenCalled()
  })
})
