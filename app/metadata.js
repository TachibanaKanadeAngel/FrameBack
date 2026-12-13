/* Read camera, lens, exposure and shoot time from the first JPEG EXIF segment.
   No identifying serials, thumbnails or GPS coordinates are read or exported. */
const PhotoMeta = (() => {
  function cleanText(raw) {
    return String(raw || '').replace(/\0.*$/, '').replace(/\s+/g, ' ').trim()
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
      parts.aperture && 'f/' + fmt(parts.aperture),
      parts.shutter && (parts.shutter < .5 ? '1/' + Math.round(1 / parts.shutter) : +parts.shutter.toFixed(2)) + ' s',
      parts.iso && 'ISO ' + parts.iso
    ].filter(Boolean)
    return list.join('   ·   ')
  }
  function formatHud(parts) {
    const fmt = x => Number(x.toFixed(1))
    return [
      parts.shutter && (parts.shutter < .5 ? '1/' + Math.round(1 / parts.shutter) : +parts.shutter.toFixed(1) + '"'),
      parts.aperture && 'F' + fmt(parts.aperture),
      parts.iso && 'ISO ' + parts.iso,
      parts.ev != null && Math.abs(parts.ev) >= 0.05 && (parts.ev > 0 ? '+' : '') + parts.ev.toFixed(1) + 'EV'
    ].filter(Boolean)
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
        const aperture = field(exif, 0x829d) || null
        const shutter = field(exif, 0x829a) || null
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
    } else if (mins < 525600) {
      span = `相隔 ${Math.round(mins / 1440)} 天`
    } else {
      const days = Math.round(mins / 1440)
      const years = Math.floor(days / 365)
      const months = Math.floor((days % 365) / 30)
      span = months ? `相隔 ${years} 年 ${months} 个月` : `相隔 ${years} 年`
    }
    const [first, second] = ta.stamp <= tb.stamp ? [ta, tb] : [tb, ta]
    const sameDay = first.date === second.date
    const range = sameDay ? `${first.time} → ${second.time}` : `${first.date} → ${second.date}`
    return { span, range, label: `${range} · ${span}`, ms: diff }
  }
  return { read, gap, empty, formatExposure }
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
