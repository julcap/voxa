import zlib, struct, math, sys
def png(path, size, rgba):
    rows = []
    c = (size - 1) / 2
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            d = math.hypot(x - c, y - c)
            a = max(0.0, min(1.0, (size * 0.42) - d + 0.5))
            # mic-ish notch: hollow ring inside
            if d < size * 0.18: a *= 0.0
            row += bytes([rgba[0], rgba[1], rgba[2], int(a * rgba[3])])
        rows.append(bytes(row))
    raw = b''.join(rows)
    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    data = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')
    open(path, 'wb').write(data)
png('assets/trayTemplate.png', 22, (0, 0, 0, 255))
png('assets/trayTemplate@2x.png', 44, (0, 0, 0, 255))
png('assets/tray.png', 32, (99, 102, 241, 255))
