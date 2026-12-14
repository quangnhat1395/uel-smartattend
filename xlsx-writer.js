/**
 * UEL SmartAttend - Bộ ghi file Excel .xlsx tối giản, không cần thư viện ngoài.
 *
 * Tạo file .xlsx chuẩn (ZIP + XML, không nén) để Excel / LibreOffice / Google
 * Sheets mở được ngay cả khi máy không có Internet. Dùng cho nút "Xuất Excel".
 *
 * Có thể nạp bằng <script> (window.UELXlsx) hoặc require() trong Node để test.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.UELXlsx = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function xmlEscape(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function columnName(index) {
    var name = '';
    var n = index + 1;
    while (n > 0) {
      var rem = (n - 1) % 26;
      name = String.fromCharCode(65 + rem) + name;
      n = Math.floor((n - 1) / 26);
    }
    return name;
  }

  function cellXml(value, rowIndex, colIndex) {
    var ref = columnName(colIndex) + (rowIndex + 1);
    if (typeof value === 'number' && isFinite(value)) {
      return '<c r="' + ref + '"><v>' + value + '</v></c>';
    }
    var text = value == null ? '' : String(value);
    if (text === '') return '';
    return '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + xmlEscape(text) + '</t></is></c>';
  }

  function sheetXml(rows) {
    var body = rows.map(function (row, r) {
      var cells = row.map(function (value, c) { return cellXml(value, r, c); }).join('');
      return '<row r="' + (r + 1) + '">' + cells + '</row>';
    }).join('');
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetData>' + body + '</sheetData></worksheet>';
  }

  function safeSheetName(name, used) {
    var base = String(name || 'Sheet').replace(/[\\\/\?\*\[\]:]/g, ' ').slice(0, 31) || 'Sheet';
    var candidate = base;
    var i = 2;
    while (used[candidate]) {
      candidate = (base.slice(0, 28) + ' ' + i).slice(0, 31);
      i++;
    }
    used[candidate] = true;
    return candidate;
  }

  function buildWorkbookBytes(sheets) {
    var list = (Array.isArray(sheets) ? sheets : []).filter(function (s) {
      return s && Array.isArray(s.rows);
    });
    if (list.length === 0) throw new Error('Không có dữ liệu để xuất Excel.');

    var used = {};
    var named = list.map(function (sheet) {
      return { name: safeSheetName(sheet.name, used), rows: sheet.rows };
    });

    var contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      named.map(function (sheet, i) {
        return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>';
      }).join('') +
      '</Types>';

    var rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>';

    var workbook = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      named.map(function (sheet, i) {
        return '<sheet name="' + xmlEscape(sheet.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>';
      }).join('') +
      '</sheets></workbook>';

    var workbookRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      named.map(function (sheet, i) {
        return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>';
      }).join('') +
      '</Relationships>';

    var files = [
      { name: '[Content_Types].xml', text: contentTypes },
      { name: '_rels/.rels', text: rootRels },
      { name: 'xl/workbook.xml', text: workbook },
      { name: 'xl/_rels/workbook.xml.rels', text: workbookRels }
    ];
    named.forEach(function (sheet, i) {
      files.push({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', text: sheetXml(sheet.rows) });
    });

    return zipStore(files);
  }

  // ---------------- ZIP (method 0 - stored, no compression) ----------------
  var CRC_TABLE = (function () {
    var table = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) {
        c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function toBytes(text) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text);
    var bytes = new Uint8Array(text.length);
    for (var i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0xFF;
    return bytes;
  }

  function dosDateTime() {
    var d = new Date();
    var year = Math.max(1980, d.getFullYear());
    var time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
    var date = ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    return { time: time, date: date };
  }

  function writeUint16(target, offset, value) {
    target[offset] = value & 0xFF;
    target[offset + 1] = (value >>> 8) & 0xFF;
  }

  function writeUint32(target, offset, value) {
    target[offset] = value & 0xFF;
    target[offset + 1] = (value >>> 8) & 0xFF;
    target[offset + 2] = (value >>> 16) & 0xFF;
    target[offset + 3] = (value >>> 24) & 0xFF;
  }

  function zipStore(files) {
    var stamp = dosDateTime();
    var chunks = [];
    var central = [];
    var offset = 0;

    files.forEach(function (file) {
      var nameBytes = toBytes(file.name);
      var dataBytes = toBytes(file.text);
      var crc = crc32(dataBytes);

      var local = new Uint8Array(30 + nameBytes.length + dataBytes.length);
      writeUint32(local, 0, 0x04034b50);
      writeUint16(local, 4, 20);          // version needed
      writeUint16(local, 6, 0x0800);      // UTF-8 filename flag
      writeUint16(local, 8, 0);           // method: stored
      writeUint16(local, 10, stamp.time);
      writeUint16(local, 12, stamp.date);
      writeUint32(local, 14, crc);
      writeUint32(local, 18, dataBytes.length);
      writeUint32(local, 22, dataBytes.length);
      writeUint16(local, 26, nameBytes.length);
      writeUint16(local, 28, 0);
      local.set(nameBytes, 30);
      local.set(dataBytes, 30 + nameBytes.length);
      chunks.push(local);

      var cd = new Uint8Array(46 + nameBytes.length);
      writeUint32(cd, 0, 0x02014b50);
      writeUint16(cd, 4, 20);             // version made by
      writeUint16(cd, 6, 20);             // version needed
      writeUint16(cd, 8, 0x0800);
      writeUint16(cd, 10, 0);
      writeUint16(cd, 12, stamp.time);
      writeUint16(cd, 14, stamp.date);
      writeUint32(cd, 16, crc);
      writeUint32(cd, 20, dataBytes.length);
      writeUint32(cd, 24, dataBytes.length);
      writeUint16(cd, 28, nameBytes.length);
      writeUint16(cd, 30, 0);
      writeUint16(cd, 32, 0);
      writeUint16(cd, 34, 0);
      writeUint16(cd, 36, 0);
      writeUint32(cd, 38, 0);
      writeUint32(cd, 42, offset);
      cd.set(nameBytes, 46);
      central.push(cd);

      offset += local.length;
    });

    var centralSize = central.reduce(function (sum, c) { return sum + c.length; }, 0);
    var eocd = new Uint8Array(22);
    writeUint32(eocd, 0, 0x06054b50);
    writeUint16(eocd, 4, 0);
    writeUint16(eocd, 6, 0);
    writeUint16(eocd, 8, files.length);
    writeUint16(eocd, 10, files.length);
    writeUint32(eocd, 12, centralSize);
    writeUint32(eocd, 16, offset);
    writeUint16(eocd, 20, 0);

    var total = offset + centralSize + eocd.length;
    var output = new Uint8Array(total);
    var cursor = 0;
    chunks.forEach(function (chunk) { output.set(chunk, cursor); cursor += chunk.length; });
    central.forEach(function (chunk) { output.set(chunk, cursor); cursor += chunk.length; });
    output.set(eocd, cursor);
    return output;
  }

  function downloadWorkbook(sheets, fileName) {
    var bytes = buildWorkbookBytes(sheets);
    var blob = new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = fileName || 'DiemDanh.xlsx';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  return {
    buildWorkbookBytes: buildWorkbookBytes,
    downloadWorkbook: downloadWorkbook
  };
});
