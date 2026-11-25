package skillhub

import (
	"archive/zip"
	"bufio"
	"bytes"
	"errors"
	"io"
	"path/filepath"
	"strings"
	"unicode/utf8"

	"golang.org/x/text/encoding"
	"gopkg.in/yaml.v3"
)

var ErrFormat = errors.New("不是一个有效的 SKILL")

type Matter[E any] struct {
	Path string // SKILL.md 在压缩包中的路径；普通文件时为空
	Data E      // Frontmatter 信息
}

type ParseOptions struct {
	Limit     int64 // 每个 SKILL.md 解析限制，大于零表示限制
	ScanN     int   // 压缩包最多解析的 SKILL 数量，大于零表示限制
	Encodings []encoding.Encoding
}

// DeepParse 会扫描压缩包内的所有 SKILL.md 信息。
func DeepParse[E any](rat io.ReaderAt, size int64, opts ParseOptions) ([]Matter[E], error) {
	matters, err := ParseZip[E](rat, size, opts)
	if err == nil {
		return matters, nil
	}
	if !errors.Is(err, zip.ErrFormat) {
		return nil, err
	}

	sr := io.NewSectionReader(rat, 0, size)
	data, err1 := ParseMD[E](sr, size)
	if err1 != nil {
		return nil, err1
	}
	matters = append(matters, Matter[E]{Data: data})

	return matters, nil
}

func ParseZip[E any](rat io.ReaderAt, size int64, opts ParseOptions) ([]Matter[E], error) {
	zr, err := zip.NewReader(rat, size)
	if err != nil {
		return nil, err
	}

	var matters []Matter[E]
	scanN := opts.ScanN
	for _, file := range zr.File {
		if scanN > 0 && len(matters) >= scanN {
			break
		}

		basename := filepath.Base(file.Name)
		if strings.ToLower(basename) != "skill.md" ||
			file.FileInfo().IsDir() {
			continue
		}

		matter, err1 := parseZip[E](file, opts)
		if err1 != nil {
			continue
		}
		matters = append(matters, matter)
	}
	if len(matters) == 0 {
		return nil, ErrFormat
	}

	return matters, nil
}

func ParseMD[E any](r io.Reader, limit int64) (E, error) {
	var e E
	buf, err := readFrontmatter(r, limit)
	if err != nil {
		return e, err
	}
	err = yaml.NewDecoder(buf).Decode(&e)

	return e, err
}

func parseZip[E any](f *zip.File, opts ParseOptions) (Matter[E], error) {
	name := f.Name
	if f.NonUTF8 || !utf8.ValidString(name) {
		for _, enc := range opts.Encodings {
			dec := enc.NewDecoder()
			if str, err := dec.String(name); err == nil {
				name = str
				break
			}
		}
	}
	matter := Matter[E]{Path: name}

	zf, err := f.Open()
	if err != nil {
		return matter, err
	}
	//goland:noinspection GoUnhandledErrorResult
	defer zf.Close()

	data, err := ParseMD[E](zf, opts.Limit)
	matter.Data = data

	return matter, err
}

func readFrontmatter(r io.Reader, limit int64) (*bytes.Buffer, error) {
	if limit > 0 {
		r = io.LimitReader(r, limit)
	} else if limit == 0 {
		r = io.LimitReader(r, 1024*1024) // 默认限制 1 MiB
	}

	scan := bufio.NewScanner(r)
	if !scan.Scan() {
		if err := scan.Err(); err != nil {
			return nil, err
		}
		return nil, ErrFormat
	}

	first := scan.Bytes()
	first = bytes.TrimPrefix(first, []byte{0xEF, 0xBB, 0xBF})
	if !bytes.Equal(first, []byte("---")) {
		return nil, ErrFormat
	}

	data := new(bytes.Buffer)
	for scan.Scan() {
		line := scan.Bytes()
		if bytes.Equal(line, []byte("---")) {
			return data, nil
		}

		data.Write(line)
		data.WriteByte('\n')
	}

	if err := scan.Err(); err != nil {
		return nil, err
	}

	return nil, ErrFormat
}
