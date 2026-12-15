/* Read camera, lens, exposure and shoot time from the first JPEG EXIF segment.
   No identifying serials, thumbnails or GPS coordinates are read or exported. */
const PhotoMeta = (() => {
  const STOPS = [1.0, 1.4, 2, 2.8, 4, 5.6, 8, 11, 16, 22]
  const QUICK_STOPS = [1.2, 1.4, 2, 2.8, 4, 5.6, 8, 11, 16]
  function formatApertureNum(x) {
    if (!(x > 0) || !Number.isFinite(x)) return ''
    if (x < 1.3 && Math.abs(x * 10 - Math.round(x * 10)) > 0.25) return Number(x.toFixed(2))
    return Number(x.toFixed(1))
  }
  function stopPos(f) {
    const v = Number(f)
    if (!(v > 0) || !Number.isFinite(v)) return 3
    const l = Math.log2(v)
    if (v <= STOPS[0]) {
      const a = Math.log2(STOPS[0]), b = Math.log2(STOPS[1])
      return (l - a) / (b - a)
    }
    for (let i = 0; i < STOPS.length - 1; i++) {
      if (v <= STOPS[i + 1]) {
        const a = Math.log2(STOPS[i]), b = Math.log2(STOPS[i + 1])
        return i + (l - a) / (b - a)
      }
    }
    const last = STOPS.length - 1
    const a = Math.log2(STOPS[last - 1]), b = Math.log2(STOPS[last])
    return last + (l - b) / (b - a)
  }
  function stopToAperture(pos) {
    const p = Math.max(-0.2, Math.min(STOPS.length, Number(pos) || 0))
    const i = Math.max(0, Math.min(STOPS.length - 2, Math.floor(p)))
    const a = Math.log2(STOPS[i]), b = Math.log2(STOPS[i + 1])
    return formatApertureNum(Math.pow(2, a + (p - i) * (b - a)))
  }
  function cleanText(raw) {
    return String(raw || '').replace(/\0.*$/, '').replace(/\s+/g, ' ').trim()
  }
  function parseAperture(text) {
    const s = cleanText(text)
    if (!s) return null
    const m = /(?:^|[^a-z0-9.])f\s*\/?\s*(\d+(?:\.\d+)?)(?=$|[^0-9.])/i.exec(s)
    if (m) {
      const v = Number(m[1])
      if (Number.isFinite(v) && v >= 0.7 && v <= 64) return formatApertureNum(v)
    }
    const r = /(?:^|[\s·,(])1\s*:\s*(\d+(?:\.\d+)?)(?=$|[\s·,)/\-])/i.exec(s)
    if (r) {
      const v = Number(r[1])
      if (Number.isFinite(v) && v >= 0.7 && v <= 64) return formatApertureNum(v)
    }
    return null
  }
  function cleanCamera(make, model) {
    const a = cleanText(make), b = cleanText(model)
    if (!a) return b
    if (!b) return a
    const brand = a.replace(/\s+(CORPORATION|CORP\.?|CO\.,?\s*LTD\.?|INC\.?|IMAGING|OPTICAL).*$/i, '').trim()
    if (b.toLowerCase().startsWith(brand.toLowerCase())) return b
    if (a.toLowerCase().startsWith(b.toLowerCase())) return a
    return brand + ' ' + b
  }
  function cleanLens(raw, camera) {
    let s = cleanText(raw)
    if (!s) return ''
    if (camera && s.toLowerCase().startsWith(camera.toLowerCase())) {
      s = s.slice(camera.length).replace(/^\s*[-—:·]?\s*/, '')
    }
    s = s.replace(/^back\s+(dual|triple|wide|telephoto)?\s*camera\s*/i, '')
    return s.length > 36 ? s.slice(0, 35) + '…' : s
  }
  function parseExifDate(raw) {
    const s = cleanText(raw)
    const m = /^(\d{4})[:\/-](\d{2})[:\/-](\d{2})\s+(\d{2}):(\d{2})(?::(\d{2}))?/.exec(s)
    if (!m) return null
    const [, y, mo, da, h, mi, se = '00'] = m
    const stamp = Date.UTC(+y, +mo - 1, +da, +h, +mi, +se)
    if (!Number.isFinite(stamp)) return null
    return {
      raw: s,
      date: `${y}.${mo}.${da}`,
      shortDate: `${y}.${mo}`,
      time: `${h}:${mi}`,
      full: `${y}.${mo}.${da} ${h}:${mi}`,
      stamp
    }
  }
  function formatExposure(parts) {
    const fmt = x => Number(x.toFixed(1))
    const f = parts.focal35 || parts.focal
    const list = [
      f && fmt(f) + ' mm',
      parts.aperture && 'f/' + formatApertureNum(parts.aperture),
      parts.shutter && (parts.shutter < .5 ? '1/' + Math.round(1 / parts.shutter) : +parts.shutter.toFixed(2)) + ' s',
      parts.iso && 'ISO ' + parts.iso
    ].filter(Boolean)
    return list.join('   ·   ')
  }
  function formatHud(parts) {
    return [
      parts.shutter && (parts.shutter < .5 ? '1/' + Math.round(1 / parts.shutter) : +parts.shutter.toFixed(1) + '"'),
      parts.aperture && 'F' + formatApertureNum(parts.aperture),
      parts.iso && 'ISO ' + parts.iso,
      parts.ev != null && Math.abs(parts.ev) >= 0.05 && (parts.ev > 0 ? '+' : '') + parts.ev.toFixed(1) + 'EV'
    ].filter(Boolean)
  }
  function hudFromText(text, overrideAperture = null) {
    const s = cleanText(text)
    if (!s) return []
    const ap = overrideAperture || parseAperture(s)
    const sh = /(?:^|[\s·,])(1\s*\/\s*\d+\s*s?|\d+(?:\.\d+)?\s*(?:s|"|″))(?=$|[\s·,])/i.exec(s)
    const iso = /(?:^|[\s·,])ISO\s*(\d{2,7})(?=$|[\s·,])/i.exec(s)
    const ev = /(?:^|[\s·,])([+-]\s*\d+(?:\.\d+)?\s*EV)(?=$|[\s·,])/i.exec(s)
    const mm = /(?:^|[\s·,])(\d+(?:\.\d+)?)\s*mm(?=$|[\s·,])/i.exec(s)
    const out = []
    if (sh) {
      const cleanSh = sh[1].replace(/\s+/g, '')
      out.push(/^1\//.test(cleanSh) ? cleanSh.replace(/s$/i, '') : cleanSh.replace(/s$/i, '"'))
    }
    if (ap) out.push('F' + formatApertureNum(ap))
    if (iso) out.push('ISO ' + iso[1])
    if (ev) out.push(ev[1].replace(/\s+/g, '').toUpperCase())
    if (!out.length && mm) out.push(mm[1] + 'mm')
    else if (out.length < 3 && mm && !sh) out.unshift(mm[1] + 'mm')
    return out
  }
  function patchHudAperture(hud, aperture) {
    if (!Array.isArray(hud) || !hud.length) return []
    const ap = formatApertureNum(aperture)
    if (!ap) return hud
    const tag = 'F' + ap
    const idx = hud.findIndex(item => /^F\d/i.test(item))
    if (idx >= 0) return hud.map((item, i) => (i === idx ? tag : item))
    const out = hud.slice()
    out.splice(out.length && /^\d|^1\//.test(out[0]) ? 1 : 0, 0, tag)
    return out
  }
  function empty() {
    return {
      make: '', model: '', camera: '', lens: '',
      focal: null, focal35: null, aperture: null, shutter: null, iso: null, ev: null,
      takenAt: null, exposure: '', hud: []
    }
  }
  function read(bytes) {
    if (!bytes || bytes.byteLength < 4) return empty()
    const d = new DataView(bytes)
    if (d.getUint16(0) !== 0xffd8) return empty()
    for (let i = 2; i + 4 <= d.byteLength;) {
      if (d.getUint8(i++) !== 255) break
      const marker = d.getUint8(i++)
      if (marker === 255) { i--; continue }
      if (marker === 218 || marker === 217) break
      const n = d.getUint16(i), end = i + n
      if (n < 2 || end > d.byteLength) break
      if (marker === 225 && n >= 16 && d.getUint32(i + 2) === 0x45786966 && d.getUint16(i + 6) === 0) {
        const base = i + 8
        const order = d.getUint16(base), le = order === 0x4949
        if (!le && order !== 0x4d4d) break
        const u16 = off => d.getUint16(base + off, le)
        const u32 = off => d.getUint32(base + off, le)
        const i32 = off => d.getInt32(base + off, le)
        if (u16(2) !== 42) break
        function field(table, key, allowMulti = false) {
          if (!table || table < 8 || base + table + 2 > end) return
          const count = u16(table)
          for (let j = 0; j < count; j++) {
            const t = table + 2 + j * 12
            if (base + t + 12 > end) break
            if (u16(t) !== key) continue
            const type = u16(t + 2), cnt = u32(t + 4), ptr = u32(t + 8)
            if (type === 2) {
              if (!cnt || cnt > 256) continue
              const start = cnt <= 4 ? t + 8 : ptr
              if (base + start + cnt > end) continue
              let out = ''
              for (let k = 0; k < cnt; k++) {
                const ch = d.getUint8(base + start + k)
                if (!ch) break
                out += String.fromCharCode(ch)
              }
              return out
            }
            if (!allowMulti && cnt !== 1) continue
            if (cnt < 1) continue
            if (type === 3) {
              if (cnt <= 2) return u16(t + 8)
              if (base + ptr + 2 <= end) return u16(ptr)
            }
            if (type === 4) {
              if (cnt === 1) return ptr
              if (base + ptr + 4 <= end) return u32(ptr)
            }
            if (type === 5 && base + ptr + 8 <= end && u32(ptr + 4)) return u32(ptr) / u32(ptr + 4)
            if (type === 10 && base + ptr + 8 <= end && i32(ptr + 4)) return i32(ptr) / i32(ptr + 4)
          }
        }
        const ifd0 = u32(4)
        const make = cleanText(field(ifd0, 0x010f))
        const model = cleanText(field(ifd0, 0x0110))
        const camera = cleanCamera(make, model)
        const exif = field(ifd0, 0x8769)
        const focal = field(exif, 0x920a) || null
        const focal35 = field(exif, 0xa405) || null
        const fnum = field(exif, 0x829d)
        const apAv = field(exif, 0x9202)
        const aperture = (typeof fnum === 'number' && Number.isFinite(fnum) && fnum > 0)
          ? fnum
          : (typeof apAv === 'number' && Number.isFinite(apAv) && apAv > -2 && apAv < 16 ? Math.pow(2, apAv / 2) : null)
        const expTime = field(exif, 0x829a)
        const tvRaw = field(exif, 0x9201)
        const shutter = (typeof expTime === 'number' && Number.isFinite(expTime) && expTime > 0)
          ? expTime
          : (typeof tvRaw === 'number' && Number.isFinite(tvRaw) && tvRaw > -10 && tvRaw < 20 ? Math.pow(2, -tvRaw) : null)
        const iso = field(exif, 0x8827, true) || field(exif, 0x8832, true) || field(exif, 0x8831, true) || null
        const evRaw = field(exif, 0x9204)
        const ev = typeof evRaw === 'number' && Number.isFinite(evRaw) ? evRaw : null
        const lens = cleanLens(field(exif, 0xa434), camera)
        const takenAt = parseExifDate(field(exif, 0x9003) || field(exif, 0x9004) || field(ifd0, 0x0132))
        const result = { make, model, camera, lens, focal, focal35, aperture, shutter, iso, ev, takenAt }
        result.exposure = formatExposure(result)
        result.hud = formatHud(result)
        return result
      }
      i = end
    }
    return empty()
  }
  function gap(a, b) {
    const ta = a?.takenAt, tb = b?.takenAt
    if (!ta || !tb) return null
    const diff = Math.abs(tb.stamp - ta.stamp)
    const mins = Math.round(diff / 60000)
    let span
    if (mins < 1) span = '同一时刻'
    else if (mins < 60) span = `相隔 ${mins} 分钟`
    else if (mins < 1440) {
      const h = Math.floor(mins / 60), m = mins % 60
      span = m ? `相隔 ${h} 小时 ${m} 分钟` : `相隔 ${h} 小时`
    } else {
      // Calendar difference, never 365/30-day approximations: no "1 年 12 个月".
      const [first, second] = ta.stamp <= tb.stamp ? [ta, tb] : [tb, ta]
      const A = new Date(first.stamp), B = new Date(second.stamp)
      const ay = A.getUTCFullYear(), am = A.getUTCMonth(), ad = A.getUTCDate()
      const by = B.getUTCFullYear(), bm = B.getUTCMonth(), bd = B.getUTCDate()
      // Whole months: step from A by m calendar months, clamping the day to month end.
      const monthMark = m => {
        const yy = ay + Math.floor((am + m) / 12), mm = (am + m) % 12
        const dim = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate()
        return Date.UTC(yy, mm, Math.min(ad, dim), A.getUTCHours(), A.getUTCMinutes(), A.getUTCSeconds())
      }
      let months = (by - ay) * 12 + (bm - am)
      if (monthMark(months) > second.stamp) months--
      if (months < 1) {
        const dayDiff = Math.round((Date.UTC(by, bm, bd) - Date.UTC(ay, am, ad)) / 86400000)
        span = `相隔 ${dayDiff} 天`
      } else {
        const years = Math.floor(months / 12), rem = months % 12
        span = years
          ? (rem ? `相隔 ${years} 年 ${rem} 个月` : `相隔 ${years} 年`)
          : `相隔 ${rem} 个月`
      }
    }
    const [first, second] = ta.stamp <= tb.stamp ? [ta, tb] : [tb, ta]
    const sameDay = first.date === second.date
    const range = sameDay ? `${first.time} → ${second.time}` : `${first.date} → ${second.date}`
    return { span, range, label: `${range} · ${span}`, ms: diff }
  }
  return {
    STOPS, QUICK_STOPS, read, gap, empty, formatExposure, formatHud,
    formatAperture: formatApertureNum, parseAperture, hudFromText, patchHudAperture,
    stopPos, stopToAperture
  }
})()
function exposureInfo(bytes) {
  return PhotoMeta.read(bytes).exposure
}
if (typeof module !== 'undefined') {
  exposureInfo.read = PhotoMeta.read
  exposureInfo.gap = PhotoMeta.gap
  exposureInfo.PhotoMeta = PhotoMeta
  module.exports = exposureInfo
}
