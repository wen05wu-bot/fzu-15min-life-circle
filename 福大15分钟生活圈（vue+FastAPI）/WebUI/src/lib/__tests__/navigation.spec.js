import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import App from '../../App.vue'
import { request } from '../api'
import { matches, parseOptions, saveOptions } from '../circle'

vi.mock('../api', () => ({ request: vi.fn(), unpackDistances: data => data }))
vi.mock('../meeting-map', () => ({
  createMeetingMap: () => ({ destroy() {}, fit() {}, show: () => [], move() {}, colors: [] }),
}))

const library = { id: 1677, name: '福州大学图书馆', aliases: ['图书馆', '福大图书馆'],
  library: true, inside: true, type: 'culture', node: 0 }
const geometry = {
  dorms: Array.from({ length: 69 }, (_, id) => ({ id, kind: 'building', node: 0, name: id + '号楼', group: '生活区' })),
  facilities: [library, { id: 100, name: '江夏学院图书馆店', inside: false, type: 'food', node: 1 }],
  candidates: [],
}
const catalog = {
  types: [{ id: 'culture', weight: 100, name: '文化' }],
  population: 69,
  speeds: { walk: 80, bike: 200 },
  inside: [1677],
  purposes: { meal: '约饭', library: '图书馆' },
  strategies: { fair: '公平', efficient: '效率', sync: '同步' },
}
const metrics = { times: Array(69).fill(5), covered: 69, coverage: 100, avg: 5, maxTime: 5, fairness: 100 }
let page
const go = name => page.get('[data-view="' + name + '"]').trigger('click')

beforeEach(async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('cancelAnimationFrame', () => {})
  window.HTMLElement.prototype.scrollIntoView = vi.fn()
  request.mockImplementation(async (key, { body } = {}) => {
    if (key === 'catalog') return catalog
    if (key === 'geometry') return geometry
    if (key === 'analysis') return { metrics, coverageByType: { culture: 100 }, nearest: { culture: 5 },
      personalScore: 100, coveredFacilityIds: [1677], distances: [0, 80] }
    if (key === 'simulation') return { ...body, combinations: 24, base: metrics, plans: {
      fair: { points: [{ name: '候选点' }], metrics, newCovered: 0 },
    } }
    if (key === 'meeting') return new Promise(() => {})
    throw new Error(key)
  })
  page = mount(App, { global: { stubs: {
    AtlasMapPanel: true, MethodDialog: true, ProcessDialog: true, UiIcon: true,
  } } })
  await flushPromises()
})
afterEach(() => {
  page?.unmount()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  history.replaceState(null, '', '/')
})

describe('应用内切页', () => {
  it('保留第四人的出行方式、个人时限和最早出发时间，返回后仍能编辑', async () => {
    await go('meeting')
    await page.get('#meSettings h2 + button').trigger('click')
    await page.get('#meOptions input[type=checkbox]').setValue(true)
    const fourth = () => page.findAll('.m-person')[3]
    await fourth().get('select').setValue('bike')
    await fourth().get('input[type=number]').setValue(22)
    await fourth().get('input[type=time]').setValue('17:55')
    await go('overview')
    await go('meeting')
    expect(page.findAll('.m-person')).toHaveLength(4)
    expect(fourth().get('select').element.value).toBe('bike')
    expect(fourth().get('input[type=number]').element.value).toBe('22')
    expect(fourth().get('input[type=time]').element.value).toBe('17:55')
    await page.get('#meSettings h2 + button').trigger('click')
    expect(page.findAll('.m-person')).toHaveLength(5)
    await page.get('#meReset').trigger('click')
    expect(page.findAll('.m-person')).toHaveLength(3)
  })
  it('从方案对比返回时同步数量和目标，改变数量即清除旧结果', async () => {
    await go('simulation')
    await page.get('#count').setValue(1)
    await page.get('#objective').setValue('fair')
    await page.get('#minutes').setValue('10')
    await page.get('#scope').setValue('in')
    await page.get('#simulate').trigger('click')
    await flushPromises()
    await page.get('.comparison-table tbody button').trigger('click')
    expect(page.get('#count').element.value).toBe('1')
    expect(page.get('#objective').element.value).toBe('fair')
    expect(page.get('#minutes').element.value).toBe('10')
    expect(page.get('#scope').element.value).toBe('in')
    expect(page.find('#impact').exists()).toBe(true)
    await page.get('#count').setValue(2)
    expect(page.find('#impact').exists()).toBe(false)
  })
  it('只确认完整名称或别名，不自动选择部分匹配的校外商户', async () => {
    await go('meeting')
    await page.get('.m-origin-btn').trigger('click')
    const search = page.get('#meTeam input[type=search]')
    await search.setValue('江夏学院图书馆')
    await search.trigger('keydown.enter')
    expect(page.find('.origin-picker').exists()).toBe(true)
    await search.setValue('图书馆')
    expect(page.get('.m-point-list button b').text()).toBe('福州大学图书馆')
    await search.trigger('keydown.enter')
    expect(page.get('.m-origin-btn').text()).toContain('福州大学图书馆')
  })
  it('恢复分享参数并校验非法值', () => {
    const q = new URLSearchParams()
    const options = {minutes: 20, scope:'in',medical:'pharmacy'}
    saveOptions(q, options)
    expect(parseOptions(q)).toEqual(options)
    expect(parseOptions(new URLSearchParams('minutes=77&scope=out&medical=bad')))
      .toEqual({minutes:15,scope:'all',medical:'all'})
    expect(matches(library,'福大图书馆',true)).toBe(true)
  })
})
