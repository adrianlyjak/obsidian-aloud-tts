#!/usr/bin/env bash
set -euo pipefail

usage() {
  echo "Usage:" >&2
  echo "  $0 download <tarball-url> <dest-tgz> [--check-sha256 <file> | --write-sha256 <file>]" >&2
  echo "  $0 installed <verified-tgz> <installed-dir>" >&2
  exit 1
}

[ $# -ge 3 ] || usage
cmd="$1"
shift

case "$cmd" in
  download)
    url="$1"
    dest="$2"
    shift 2

    mode=""
    sha_file=""
    if [ $# -eq 2 ]; then
      mode="$1"
      sha_file="$2"
    elif [ $# -ne 0 ]; then
      usage
    fi

    url_re='^https://github\.com/adrianlyjak/open-tts/releases/download/v([0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?)/open-tts-([0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?)\.tgz$'
    if [[ ! "$url" =~ $url_re ]]; then
      echo "Refusing untrusted open-tts tarball URL: $url" >&2
      exit 1
    fi

    ver="${BASH_REMATCH[1]}"
    file_ver="${BASH_REMATCH[3]}"
    if [ "$ver" != "$file_ver" ]; then
      echo "Tag version ($ver) does not match tarball filename version ($file_ver)" >&2
      exit 1
    fi

    curl -fsSL --proto '=https' --tlsv1.2 "$url" -o "$dest"

    gh attestation verify "$dest" \
      --repo adrianlyjak/open-tts \
      --signer-workflow adrianlyjak/open-tts/.github/workflows/release.yml \
      --source-ref "refs/tags/v${ver}"

    actual_sha="$(sha256sum "$dest" | awk '{print $1}')"
    expected_line="${actual_sha}  open-tts-${ver}.tgz"

    if [ "$mode" = "--check-sha256" ]; then
      if [ ! -f "$sha_file" ]; then
        echo "Missing digest file: $sha_file" >&2
        exit 1
      fi
      pinned_line="$(tr -d '\r' < "$sha_file")"
      if [ "$pinned_line" != "$expected_line" ]; then
        echo "open-tts SHA-256 mismatch!" >&2
        echo "  pinned: $pinned_line" >&2
        echo "  actual: $expected_line" >&2
        exit 1
      fi
      echo "Verified open-tts v${ver} attestation and SHA-256 (${actual_sha})"
    elif [ "$mode" = "--write-sha256" ]; then
      printf '%s\n' "$expected_line" > "$sha_file"
      echo "Verified open-tts v${ver} attestation and wrote ${sha_file} (${actual_sha})"
    elif [ -n "$mode" ]; then
      usage
    fi
    ;;

  installed)
    verified_tgz="$1"
    installed_dir="$2"
    if [ ! -f "$verified_tgz" ] || [ ! -d "$installed_dir" ]; then
      echo "Missing verified tarball ($verified_tgz) or installed dir ($installed_dir)" >&2
      exit 1
    fi
    tmp_dir="$(mktemp -d)"
    trap 'rm -rf "$tmp_dir"' EXIT
    tar -xzf "$verified_tgz" -C "$tmp_dir"
    diff -rq "$tmp_dir/package" "$installed_dir"
    echo "Verified ${installed_dir} matches attested tarball byte-for-byte"
    ;;

  *)
    usage
    ;;
esac
