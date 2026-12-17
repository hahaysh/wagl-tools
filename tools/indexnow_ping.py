#!/usr/bin/env python3
"""와글툴(WaglTools) IndexNow 자동 색인 통보.

사이트맵에 실린 URL을 IndexNow 공유 엔드포인트(api.indexnow.org)로 보내
Bing·Yandex·Seznam·Naver에 "이 URL들이 새로 생기거나 바뀌었다"고 알린다.
GitHub Actions(.github/workflows/indexnow.yml)가 GitHub Pages 배포가 끝난 뒤
이 스크립트를 실행한다. 손으로 돌릴 때도 같은 방식으로 쓴다.

    python3 tools/indexnow_ping.py                # 키 파일 확인 → 통보
    python3 tools/indexnow_ping.py --wait-key     # 키 파일이 라이브 200이 될 때까지 기다린 뒤 통보
    python3 tools/indexnow_ping.py --dry-run      # 보낼 내용만 출력
    python3 tools/indexnow_ping.py --check-key    # 키 파일만 확인

응답 코드: 200 = 접수 완료, 202 = 접수(키 검증 보류). 둘 다 성공으로 본다.
문서: https://www.indexnow.org/documentation
"""
import argparse
import json
import pathlib
import re
import sys
import time
import urllib.error
import urllib.request

HOST = "tools.waglwagl.com"
KEY = "ecc1eeb6e2c240df927c59683a4f439b"          # 사이트 루트 /{KEY}.txt 로 공개되는 검증 키
KEY_LOCATION = f"https://{HOST}/{KEY}.txt"
ENDPOINT = "https://api.indexnow.org/indexnow"
USER_AGENT = f"WaglNet-IndexNow/1.0 (+https://{HOST}/)"

SCRIPT_DIR = pathlib.Path(__file__).resolve().parent
ROOT = SCRIPT_DIR.parent


def http_get(url, timeout=20):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.status, resp.read().decode("utf-8", "replace")


def find_sitemap():
    """저장소 루트(sitemap.xml) 또는 빌드 산출물(site/sitemap.xml)에서 찾는다."""
    for path in (ROOT / "sitemap.xml", ROOT / "site" / "sitemap.xml",
                 pathlib.Path("sitemap.xml"), pathlib.Path("site") / "sitemap.xml"):
        if path.is_file():
            return path
    raise SystemExit("sitemap.xml을 찾지 못했습니다 (저장소 루트 또는 site/)")


def sitemap_urls(path):
    text = path.read_text(encoding="utf-8")
    urls = [u.strip() for u in re.findall(r"<loc>\s*(.*?)\s*</loc>", text, re.S)]
    return [u for u in urls if u.startswith(f"https://{HOST}/")]


def check_key(quiet=False):
    """사이트 루트의 키 파일이 200으로 키 값을 돌려주는지 확인한다."""
    try:
        status, body = http_get(KEY_LOCATION)
    except urllib.error.HTTPError as exc:
        if not quiet:
            print(f"키 파일 {KEY_LOCATION} → HTTP {exc.code} (아직 배포 전일 수 있습니다)")
        return False
    except Exception as exc:  # noqa: BLE001 — 네트워크 오류도 '아직 아님'으로 본다
        if not quiet:
            print(f"키 파일 확인 실패: {exc}")
        return False
    ok = status == 200 and body.strip() == KEY
    if not quiet:
        print(f"키 파일 {KEY_LOCATION} → HTTP {status} · 내용 일치 {ok}")
    return ok


def wait_for_key(max_wait, interval):
    deadline = time.time() + max_wait
    attempt = 0
    while True:
        attempt += 1
        if check_key(quiet=attempt % 4 != 1):
            print(f"키 파일 배포 확인 (시도 {attempt}회)")
            return True
        if time.time() + interval > deadline:
            print(f"{max_wait}초 안에 {KEY_LOCATION} 이 키 값을 돌려주지 않았습니다.")
            return False
        time.sleep(interval)


def submit(urls, dry_run=False):
    payload = {
        "host": HOST,
        "key": KEY,
        "keyLocation": KEY_LOCATION,
        "urlList": urls,
    }
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    print(f"IndexNow 제출: {len(urls)}개 URL → {ENDPOINT}")
    for url in urls:
        print(f"  - {url}")
    if dry_run:
        print(json.dumps(payload, ensure_ascii=False, indent=2))
        return 0
    req = urllib.request.Request(
        ENDPOINT,
        data=body,
        method="POST",
        headers={
            "Content-Type": "application/json; charset=utf-8",
            "User-Agent": USER_AGENT,
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            status = resp.status
            text = resp.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as exc:
        status = exc.code
        text = exc.read().decode("utf-8", "replace")
    except Exception as exc:  # noqa: BLE001
        print(f"✗ IndexNow 요청 실패: {exc}")
        return 1
    print(f"응답 HTTP {status} · {text.strip()[:200] or '(본문 없음)'}")
    if status in (200, 202):
        print("✓ IndexNow 접수 완료" + (" (202: 키 검증 보류)" if status == 202 else ""))
        return 0
    print("✗ IndexNow가 접수하지 않았습니다 (400 형식 오류 / 403 키 불일치 / 422 URL·호스트 불일치 / 429 과다 요청)")
    return 1


def main():
    parser = argparse.ArgumentParser(description="와글툴 IndexNow 자동 색인 통보")
    parser.add_argument("--wait-key", action="store_true", help="키 파일이 라이브 200이 될 때까지 기다린다")
    parser.add_argument("--max-wait", type=int, default=600, help="키 파일 대기 최대 초 (기본 600)")
    parser.add_argument("--interval", type=int, default=15, help="키 파일 확인 간격 초 (기본 15)")
    parser.add_argument("--check-key", action="store_true", help="키 파일만 확인하고 끝낸다")
    parser.add_argument("--dry-run", action="store_true", help="요청 본문만 출력한다")
    args = parser.parse_args()

    if args.check_key:
        return 0 if check_key() else 1

    if args.wait_key:
        if not wait_for_key(args.max_wait, args.interval):
            return 1
    elif not check_key():
        print("키 파일이 아직 라이브가 아닙니다. --wait-key 로 기다리거나 배포 뒤에 다시 실행하세요.")
        return 1

    urls = sitemap_urls(find_sitemap())
    if not urls:
        print(f"sitemap.xml에 {HOST} URL이 없습니다.")
        return 1
    if len(urls) > 10000:
        print(f"URL {len(urls)}개 — IndexNow 한 번에 10,000개까지라 앞에서 자릅니다.")
        urls = urls[:10000]
    return submit(urls, dry_run=args.dry_run)


if __name__ == "__main__":
    sys.exit(main())
