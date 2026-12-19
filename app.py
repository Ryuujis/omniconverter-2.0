"""Misacon — yerel medya ve format dönüştürme sunucusu."""
import datetime
import io
import json
import os
import re
import shutil
import subprocess
import tempfile
import warnings
import zipfile
import xml.etree.ElementTree as ET
from urllib.parse import quote, urlparse

warnings.filterwarnings('ignore')

import requests
from flask import Flask, Response, jsonify, redirect, render_template, request, send_file, session, url_for

try:
    from PIL import Image, ImageOps
except ImportError:  # pragma: no cover
    Image = None
    ImageOps = None

try:
    import fitz  # PyMuPDF
except ImportError:  # pragma: no cover
    fitz = None

try:
    import yt_dlp
except ImportError:  # pragma: no cover
    yt_dlp = None

try:
    import parth_dl
except ImportError:  # pragma: no cover
    parth_dl = None

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

# .env yükleyici
def _load_env():
    env_file = os.path.join(BASE_DIR, '.env')
    try:
        from dotenv import load_dotenv
        load_dotenv(env_file)
    except Exception:
        pass
    if os.path.exists(env_file):
        try:
            with open(env_file, 'r', encoding='utf-8') as f:
                for line in f:
                    line = line.strip()
                    if not line or line.startswith('#') or '=' not in line:
                        continue
                    k, v = line.split('=', 1)
                    k = k.strip()
                    v = v.strip().strip("'\"")
                    if k and k not in os.environ:
                        os.environ[k] = v
        except Exception:
            pass

_load_env()

app = Flask(__name__)
app.secret_key = os.environ.get('SECRET_KEY', 'misacon-super-secret-kirito-auth-key-2026-prod')
app.config['MAX_CONTENT_LENGTH'] = 100 * 1024 * 1024
app.config['TEMPLATES_AUTO_RELOAD'] = True
app.config['SEND_FILE_MAX_AGE_DEFAULT'] = 0
app.config['PERMANENT_SESSION_LIFETIME'] = datetime.timedelta(days=30)

USER_AGENT = ('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
              '(KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36')


# --------------------------------------------------------------------------
# Kimlik doğrulama & Oturum
# --------------------------------------------------------------------------
@app.before_request
def auth_middleware():
    if request.path.startswith('/static/') or request.path == '/api/health':
        return None
    if request.endpoint in ('login', 'static', 'health'):
        return None
    if not session.get('logged_in'):
        if request.path.startswith('/api/'):
            return jsonify({'success': False, 'error': 'Giriş yapmanız gerekiyor.', 'login_required': True}), 401
        return redirect(url_for('login'))


def _configured_users():
    return {
        os.environ.get('ADMIN_USERNAME', 'kirito'): os.environ.get('ADMIN_PASSWORD', 'asuna<3kirito'),
        'haruka': 'haruka124',
    }


@app.route('/login', methods=['GET', 'POST'])
def login():
    if session.get('logged_in'):
        return redirect(url_for('index'))

    error = None
    if request.method == 'POST':
        username = request.form.get('username', '').strip()
        password = request.form.get('password', '').strip()

        users = _configured_users()
        if username in users and users[username] == password:
            session.permanent = True
            session['logged_in'] = True
            session['username'] = username
            return redirect(url_for('index'))
        else:
            error = 'Hatalı kullanıcı adı veya şifre!'

    return render_template('login.html', error=error)


@app.route('/logout')
def logout():
    session.clear()
    return redirect(url_for('login'))


# --------------------------------------------------------------------------
# Sayfa ve sağlık
# --------------------------------------------------------------------------
@app.route('/')
def index():
    return render_template('index.html')


@app.route('/api/health')
def health():
    return jsonify({
        'status': 'online',
        'has_ytdlp': yt_dlp is not None,
        'has_pillow': Image is not None,
        'has_parthdl': parth_dl is not None,
    })


# --------------------------------------------------------------------------
# Medya analizi
# --------------------------------------------------------------------------
def detect_platform(url):
    u = url.lower()
    if 'instagram.com' in u:
        return 'instagram'
    if 'youtube.com' in u or 'youtu.be' in u:
        return 'youtube'
    if 'tiktok.com' in u:
        return 'tiktok'
    if 'twitter.com' in u or 'x.com' in u:
        return 'twitter'
    if 'pinterest.' in u or 'pin.it' in u:
        return 'pinterest'
    if 'kick.com' in u:
        return 'kick'
    return 'generic'


def instagram_shortcode(url):
    for pattern in (r'instagram\.com/share/reel/([A-Za-z0-9_-]+)',
                    r'instagram\.com/(?:reel|reels|p|tv)/([A-Za-z0-9_-]+)'):
        m = re.search(pattern, url)
        if m:
            return m.group(1)
    return None


def youtube_id(url):
    for pattern in (r'[?&]v=([A-Za-z0-9_-]{11})',
                    r'youtu\.be/([A-Za-z0-9_-]{11})',
                    r'/shorts/([A-Za-z0-9_-]{11})',
                    r'/embed/([A-Za-z0-9_-]{11})',
                    r'/([A-Za-z0-9_-]{11})(?:[?&#/]|$)'):
        m = re.search(pattern, url)
        if m:
            return m.group(1)
    return None


def _find_ytdlp_bin():
    local_bin = os.path.join(BASE_DIR, 'bin', 'yt-dlp')
    if os.path.isfile(local_bin) and os.access(local_bin, os.X_OK):
        return local_bin
    return shutil.which('yt-dlp')


def ytdlp_extract(url, extra=None):
    ytdlp_bin = _find_ytdlp_bin()
    if ytdlp_bin:
        cmd = [ytdlp_bin, '-J', '--no-playlist', '--no-warnings', '--socket-timeout', '12', url]
        try:
            res = subprocess.run(cmd, capture_output=True, text=True, timeout=35)
            if res.returncode == 0 and res.stdout.strip():
                return json.loads(res.stdout)
        except Exception:
            pass
    if yt_dlp is None:
        return None
    opts = {
        'quiet': True,
        'no_warnings': True,
        'skip_download': True,
        'socket_timeout': 6,
        'noplaylist': True,
        # Biçim seçimini yt-dlp'ye bırakma: ham listeyi biz süzüyoruz.
        'format': 'all',
        'ignore_no_formats_error': True,
    }
    if extra:
        opts.update(extra)
    try:
        with yt_dlp.YoutubeDL(opts) as ydl:
            return ydl.extract_info(url, download=False)
    except Exception:
        return None


def best_direct_url(info):
    """Sesli tek dosya akışını tercih et; yoksa herhangi bir doğrudan video akışı."""
    if info.get('url') and 'manifest' not in info['url']:
        return info['url']
    usable = [f for f in info.get('formats') or []
              if f.get('url') and 'manifest' not in f['url']
              and not str(f.get('protocol') or '').startswith('m3u8')
              and f.get('vcodec') != 'none']
    with_audio = [f for f in usable if f.get('acodec') != 'none']
    pool = with_audio or usable
    return pool[-1]['url'] if pool else ''


def height_label(h):
    if h and h >= 2160:
        return '2160p', '4K 2160p'
    if h and h >= 1440:
        return '1440p', '2K 1440p'
    if h and h >= 1080:
        return '1080p', '1080p Full HD'
    if h and h >= 720:
        return '720p', '720p HD'
    if h and h >= 480:
        return '480p', '480p SD'
    if h and h >= 360:
        return '360p', '360p Standart'
    if h and h >= 240:
        return '240p', '240p'
    if h and h > 0:
        return '144p', f'{h}p'
    return 'audio', 'MP3 / Ses'


def empty_result(url, platform):
    return {
        'url': url, 'platform': platform, 'title': '', 'thumbnail': '',
        'duration': 0, 'author': '', 'formats': [], 'direct_video_url': '',
        'embed_url': '', 'fallback_links': {},
    }


def analyze_instagram(url, data):
    code = instagram_shortcode(url)
    if code:
        data['embed_url'] = f'https://www.instagram.com/p/{code}/embed/'
        data['thumbnail'] = f'https://www.instagram.com/p/{code}/media/?size=l'
        data['fallback_links'] = {
            'snapinsta': f'https://snapinsta.app/?url={quote(url, safe="")}',
            'fastdl': f'https://fastdl.app/?url={quote(url, safe="")}',
            'saveclip': f'https://saveclip.app/?url={quote(url, safe="")}',
            'ddinstagram': f'https://www.ddinstagram.com/reel/{code}',
        }
    data['title'] = f'Instagram Reel ({code})' if code else 'Instagram Reel'

    if parth_dl is not None:
        try:
            info = parth_dl.get_info(url) or {}
            title = info.get('title') or info.get('caption')
            if title:
                data['title'] = title
            if info.get('thumbnail'):
                data['thumbnail'] = info['thumbnail']
            if info.get('uploader'):
                data['author'] = info['uploader']
            if info.get('duration'):
                data['duration'] = int(info['duration'] or 0)
            candidates = list(info.get('formats') or [])
            for entry in info.get('entries') or []:
                if entry.get('kind', 'video') == 'video':
                    candidates.extend(entry.get('formats') or [])
            seen_urls = set()
            for f in candidates:
                furl = f.get('url')
                if not furl or furl in seen_urls:
                    continue
                seen_urls.add(furl)
                res = f.get('resolution') or (
                    f"{f.get('width')}x{f.get('height')}" if f.get('height') else 'HD')
                height = f.get('height') or 0
                tag = '1080p' if ('1080' in str(res) or 'HD' in str(res) or height >= 1080) else '720p'
                data['formats'].append({
                    'id': f.get('format_id') or f'ig_{len(data["formats"])}',
                    'label': f'{tag} MP4 Video',
                    'quality': 1080 if tag == '1080p' else 720,
                    'quality_tag': tag, 'ext': 'mp4', 'type': 'video',
                    'url': furl, 'filesize': f.get('filesize') or 0,
                })
                if not data['direct_video_url']:
                    data['direct_video_url'] = furl
        except Exception:
            pass

    if not data['direct_video_url']:
        info = ytdlp_extract(url)
        if info:
            data['title'] = info.get('title') or data['title']
            data['thumbnail'] = info.get('thumbnail') or data['thumbnail']
            data['author'] = info.get('uploader') or data['author']
            data['duration'] = int(info.get('duration') or 0)
            direct = best_direct_url(info)
            if direct:
                data['direct_video_url'] = direct
                data['formats'] += [
                    {'id': 'ig_1080', 'label': '1080p Full HD MP4', 'quality': 1080,
                     'quality_tag': '1080p', 'ext': 'mp4', 'type': 'video', 'url': direct, 'filesize': 0},
                    {'id': 'ig_720', 'label': '720p HD MP4 (Hızlı)', 'quality': 720,
                     'quality_tag': '720p', 'ext': 'mp4', 'type': 'video', 'url': direct, 'filesize': 0},
                ]

    if data['direct_video_url'] and not any(f['type'] == 'audio' for f in data['formats']):
        data['formats'].append({
            'id': 'ig_audio', 'label': 'MP3 Ses / Müzik (320 kbps)', 'quality': 0,
            'quality_tag': 'audio', 'ext': 'mp4', 'type': 'audio',
            'url': data['direct_video_url'], 'filesize': 0,
        })


def analyze_youtube(url, data):
    vid = youtube_id(url)
    if vid:
        data['thumbnail'] = f'https://img.youtube.com/vi/{vid}/maxresdefault.jpg'
        data['embed_url'] = f'https://www.youtube-nocookie.com/embed/{vid}'
    enc = quote(url, safe='')
    watch = f'youtube.com/watch?v={vid}' if vid else url
    data['fallback_links'] = {
        'ssyoutube': f'https://ssyoutube.com/{watch}',
        'y2mate_mp4': f'https://www.y2mate.com/youtube/{vid or ""}',
        'y2mate_mp3': f'https://www.y2mate.com/youtube-mp3/{vid or ""}',
        'savefrom': f'https://en.savefrom.net/?url={enc}',
        'yt1s': f'https://yt1s.com/en?q={enc}',
    }
    try:
        r = requests.get('https://www.youtube.com/oembed',
                         params={'url': url, 'format': 'json'}, timeout=4)
        if r.ok:
            o = r.json()
            data['title'] = o.get('title', '')
            data['author'] = o.get('author_name', '')
    except Exception:
        pass

    info = ytdlp_extract(url, {'extractor_args': {'youtube': {'player_client': ['android', 'android_vr', 'default']}}})
    if not info:
        info = ytdlp_extract(url, {'extractor_args': {'youtube': {'player_client': ['web', 'mweb']}}})
    if not info:
        return
    data['title'] = info.get('title') or data['title']
    data['author'] = info.get('uploader') or info.get('channel') or data['author']
    data['duration'] = int(info.get('duration') or 0)
    if info.get('thumbnail'):
        data['thumbnail'] = info['thumbnail']

    by_height = {}
    seen_audio = set()
    audio = []
    direct_muxed = ''

    for f in info.get('formats') or []:
        furl = f.get('url') or ''
        if not furl or 'manifest' in furl:
            continue
        vcodec, acodec = (f.get('vcodec') or 'none'), (f.get('acodec') or 'none')
        size = f.get('filesize') or f.get('filesize_approx') or 0
        h = int(f.get('height') or 0)
        fid = str(f.get('format_id') or '')

        if vcodec != 'none' and h > 0:
            is_h264 = ('avc' in vcodec.lower() or 'h264' in vcodec.lower())
            has_audio = (acodec != 'none')
            fps = int(f.get('fps') or 0)
            tbr = float(f.get('tbr') or 0)
            # MacBook/QuickTime uyumu için önce H.264 (avc1), sonra sesli tek dosya, sonra yüksek fps/bitrate
            score = (1 if is_h264 else 0, 1 if has_audio else 0, fps, tbr)
            prev = by_height.get(h)
            if prev and prev[0] >= score:
                continue
            tag, nice = height_label(h)
            fps_str = f' {fps}fps' if fps > 30 else ''
            # Yükseklik bazlı seçici: istemci değişse bile tam çözünürlüğü + AAC sesi alır
            dl_fmt = (
                f'bestvideo[height<={h}][vcodec^=avc1]+bestaudio[ext=m4a]/'
                f'bestvideo[height<={h}]+bestaudio/'
                f'best[height<={h}]/best'
            )
            by_height[h] = (score, {
                'id': dl_fmt,
                'label': f'MP4 {nice}{fps_str} (Video + Ses)',
                'quality': h,
                'quality_tag': tag,
                'ext': 'mp4',
                'type': 'video',
                'url': furl,
                'source_url': url,
                'filesize': size,
            })
            if has_audio and not direct_muxed:
                direct_muxed = furl
        elif vcodec == 'none' and acodec != 'none':
            abr = int(f.get('abr') or 0)
            ext = (f.get('ext') or 'm4a').lower()
            is_m4a = (ext == 'm4a' or 'mp4a' in acodec.lower())
            key = f'audio_{abr}'
            if key in seen_audio and not is_m4a:
                continue
            seen_audio.add(key)
            audio = [a for a in audio if a.get('_key') != key]
            audio.append({
                'id': fid or 'bestaudio[ext=m4a]/bestaudio',
                'label': f'Ses ({abr} kbps M4A)' if abr else 'Ses (M4A)',
                'quality': 0,
                'quality_tag': 'audio',
                'ext': 'm4a',
                'type': 'audio',
                'url': furl,
                'source_url': url,
                'filesize': size,
                'abr': abr,
                '_key': key,
            })

    video = [item[1] for item in sorted(by_height.values(), key=lambda x: x[1]['quality'], reverse=True)]
    audio.sort(key=lambda x: x['abr'], reverse=True)
    for a in audio:
        a.pop('_key', None)
    data['formats'] = video + audio
    if direct_muxed:
        data['direct_video_url'] = direct_muxed
    elif video:
        data['direct_video_url'] = video[0]['url']


def analyze_kick(url, data):
    info = ytdlp_extract(url, {'socket_timeout': 10})
    if not info:
        return
    if info.get('extractor') == 'kick:live':
        raise ValueError('Canlı yayınlar doğrudan indirilemez; lütfen Kick klip veya geçmiş yayın (VOD) bağlantısı girin.')

    data['title'] = info.get('title') or 'Kick Video'
    data['thumbnail'] = info.get('thumbnail') or ''
    data['author'] = info.get('uploader') or info.get('channel') or ''
    data['duration'] = int(info.get('duration') or 0)

    by_height = {}
    fallback_videos = []
    audio = []
    for f in info.get('formats') or []:
        furl = f.get('url') or ''
        if not furl:
            continue
        vcodec = f.get('vcodec') or ''
        acodec = f.get('acodec') or ''
        size = f.get('filesize') or f.get('filesize_approx') or 0
        if vcodec == 'none' and acodec not in ('', 'none'):
            abr = int(f.get('abr') or 0)
            audio.append({
                'id': f.get('format_id') or f'kick_audio_{len(audio)}',
                'label': f'Ses ({abr} kbps)' if abr else 'Ses Akışı',
                'quality': 0, 'quality_tag': 'audio',
                'ext': f.get('ext') or 'm4a', 'type': 'audio',
                'url': furl, 'filesize': size,
            })
            continue
        if vcodec == 'none':
            continue

        h = int(f.get('height') or 0)
        fps = int(f.get('fps') or 0)
        if h > 0:
            prev = by_height.get(h)
            score = (fps, f.get('tbr') or 0)
            if prev and prev[0] >= score:
                continue
            tag, _ = height_label(h)
            fps_str = f' ({fps}fps)' if fps > 30 else ''
            by_height[h] = (score, {
                'id': f.get('format_id') or f'kick_{h}',
                'label': f'MP4 {h}p{fps_str}',
                'quality': h, 'quality_tag': tag,
                'ext': 'mp4', 'type': 'video',
                'url': furl, 'filesize': size,
            })
        elif not fallback_videos:
            fallback_videos.append({
                'id': f.get('format_id') or 'kick_hd',
                'label': 'HD MP4 Video',
                'quality': 720, 'quality_tag': '720p',
                'ext': 'mp4', 'type': 'video',
                'url': furl, 'filesize': size,
            })

    videos = [item[1] for item in sorted(by_height.values(), key=lambda x: x[1]['quality'], reverse=True)]
    if not videos:
        videos = fallback_videos
    data['formats'] = videos + audio
    direct_mp4 = next((v['url'] for v in videos if '.m3u8' not in v['url'].lower()), '')
    data['direct_video_url'] = direct_mp4 or (videos[0]['url'] if videos else '')


def analyze_tiktok(url, data):
    enc = quote(url, safe='')
    data['fallback_links'] = {
        'snaptik': f'https://snaptik.app/?url={enc}',
        'ssstik': f'https://ssstik.io/en?url={enc}',
    }

    info = ytdlp_extract(url, {'socket_timeout': 10})
    if info:
        data['title'] = info.get('title') or 'TikTok Video'
        data['thumbnail'] = info.get('thumbnail') or ''
        data['author'] = info.get('uploader') or info.get('creator') or info.get('channel') or ''
        data['duration'] = int(info.get('duration') or 0)

        by_height = {}
        for f in info.get('formats') or []:
            furl = f.get('url') or ''
            if not furl:
                continue
            vcodec = f.get('vcodec') or ''
            acodec = f.get('acodec') or ''
            if vcodec == 'none' or acodec == 'none':
                continue
            fid = str(f.get('format_id') or '')
            # Filigranlı 'download' veya tarayıcıda sorun çıkarabilen bytevc1 yerine h264'ü tercih et
            is_h264 = 'h264' in vcodec.lower() or 'avc' in vcodec.lower() or 'h264' in fid.lower()
            is_watermarked = fid.lower().startswith('download')
            h = int(f.get('height') or 0)
            tbr = float(f.get('tbr') or 0)
            score = (0 if is_watermarked else 1, 1 if is_h264 else 0, tbr)

            prev = by_height.get(h)
            if prev and prev[0] >= score:
                continue
            tag, _ = height_label(h)
            if h <= 0:
                tag = '720p'
            label = f'MP4 {h}p (Filigransız)' if (h > 0 and not is_watermarked) else (f'MP4 {h}p' if h > 0 else 'HD MP4 Video')
            by_height[h] = (score, {
                'id': fid or f'tt_{h}',
                'label': label,
                'quality': h or 720,
                'quality_tag': tag,
                'ext': 'mp4',
                'type': 'video',
                'url': furl,
                'source_url': url,
                'filesize': f.get('filesize') or f.get('filesize_approx') or 0,
            })

        videos = [item[1] for item in sorted(by_height.values(), key=lambda x: x[1]['quality'], reverse=True)]
        data['formats'].extend(videos)
        if videos:
            best_id = videos[0]['id']
            data['direct_video_url'] = f'/api/proxy-download?source_url={enc}&format_id={quote(best_id, safe="")}&inline=1'
            data['formats'].append({
                'id': 'bestaudio/best',
                'label': 'Ses / Müzik (MP3/M4A)',
                'quality': 0,
                'quality_tag': 'audio',
                'ext': 'm4a',
                'type': 'audio',
                'url': videos[0]['url'],
                'source_url': url,
                'filesize': 0,
            })

    if not data['formats']:
        try:
            r = requests.post('https://www.tikwm.com/api/', data={'url': url, 'hd': 1},
                              headers={'User-Agent': USER_AGENT}, timeout=10)
            j = r.json() if r.ok else {}
            d = j.get('data') or {}
            if j.get('code') == 0 and d:
                data['title'] = d.get('title') or data['title'] or 'TikTok Video'
                data['thumbnail'] = d.get('cover') or d.get('origin_cover') or data['thumbnail']
                author = d.get('author') or {}
                data['author'] = author.get('nickname') or author.get('unique_id') or data['author']
                data['duration'] = int(d.get('duration') or data['duration'] or 0)
                if d.get('hdplay'):
                    data['formats'].append({
                        'id': 'tt_hd', 'label': '1080p Full HD MP4 (Filigransız)',
                        'quality': 1080, 'quality_tag': '1080p', 'ext': 'mp4',
                        'type': 'video', 'url': d['hdplay'], 'filesize': d.get('hd_size') or 0,
                    })
                if d.get('play'):
                    data['formats'].append({
                        'id': 'tt_sd', 'label': '720p HD MP4 (Filigransız)',
                        'quality': 720, 'quality_tag': '720p', 'ext': 'mp4',
                        'type': 'video', 'url': d['play'], 'filesize': d.get('size') or 0,
                    })
                if d.get('music'):
                    data['formats'].append({
                        'id': 'tt_audio', 'label': 'Ses / Müzik (MP3)',
                        'quality': 0, 'quality_tag': 'audio', 'ext': 'mp3',
                        'type': 'audio', 'url': d['music'], 'filesize': 0,
                    })
                if data['formats']:
                    data['direct_video_url'] = data['formats'][0]['url']
        except Exception:
            pass


def analyze_generic(url, data):
    info = ytdlp_extract(url, {'socket_timeout': 10})
    if not info:
        return
    data['title'] = info.get('title') or ''
    data['thumbnail'] = info.get('thumbnail') or ''
    data['author'] = info.get('uploader') or ''
    data['duration'] = int(info.get('duration') or 0)

    by_height = {}
    for f in info.get('formats') or []:
        furl = f.get('url') or ''
        if not furl:
            continue
        vcodec = f.get('vcodec') or ''
        acodec = f.get('acodec') or ''
        if vcodec == 'none':
            continue
        h = int(f.get('height') or 0)
        if h <= 0:
            continue
        is_h264 = ('avc' in vcodec.lower() or 'h264' in vcodec.lower())
        has_audio = (acodec not in ('', 'none'))
        score = (1 if is_h264 else 0, 1 if has_audio else 0, float(f.get('tbr') or 0))
        prev = by_height.get(h)
        if prev and prev[0] >= score:
            continue
        fid = str(f.get('format_id') or '')
        dl_fmt = fid if has_audio else f'{fid}+bestaudio[ext=m4a]/{fid}+bestaudio/{fid}'
        tag, nice = height_label(h)
        by_height[h] = (score, {
            'id': dl_fmt or f'gen_{h}',
            'label': f'MP4 {nice}',
            'quality': h,
            'quality_tag': tag,
            'ext': 'mp4',
            'type': 'video',
            'url': furl,
            'source_url': url,
            'filesize': f.get('filesize') or f.get('filesize_approx') or 0,
        })

    videos = [item[1] for item in sorted(by_height.values(), key=lambda x: x[1]['quality'], reverse=True)]
    if videos:
        data['formats'].extend(videos)
        data['direct_video_url'] = best_direct_url(info) or videos[0]['url']
    else:
        direct = best_direct_url(info)
        if direct:
            data['direct_video_url'] = direct
            data['formats'].append({'id': 'hd', 'label': 'HD MP4 Video', 'quality': 720,
                                    'quality_tag': '720p', 'ext': 'mp4', 'type': 'video',
                                    'url': direct, 'filesize': 0})


@app.route('/api/media-info', methods=['POST'])
def media_info():
    payload = request.get_json(silent=True) or {}
    url = (payload.get('url') or '').strip()
    if not url:
        return jsonify({'error': 'Geçerli bir URL giriniz.'}), 400
    try:
        platform = detect_platform(url)
        data = empty_result(url, platform)
        if platform == 'instagram':
            analyze_instagram(url, data)
        elif platform == 'youtube':
            analyze_youtube(url, data)
        elif platform == 'kick':
            analyze_kick(url, data)
        elif platform == 'tiktok':
            analyze_tiktok(url, data)
        else:
            analyze_generic(url, data)
        return jsonify({'success': True, 'data': data})
    except Exception as exc:
        return jsonify({'error': f'Analiz başarısız: {exc}'}), 500


def _find_ffmpeg():
    found = shutil.which('ffmpeg')
    if found:
        return found
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return None


def _ensure_mac_compatible(ffmpeg_bin, in_path, tmpdir, want_audio=False):
    """MacBook / QuickTime uyumlu çıktı üret (Video: H.264 + AAC MP4 faststart, Ses: AAC M4A)."""
    if not ffmpeg_bin or not os.path.exists(in_path):
        return in_path
    probe = subprocess.run([ffmpeg_bin, '-i', in_path], capture_output=True, text=True)
    info = (probe.stderr or '').lower()

    if want_audio:
        has_aac = 'audio: aac' in info
        out_audio = os.path.join(tmpdir, 'mac_audio.m4a')
        cmd = [ffmpeg_bin, '-y', '-i', in_path, '-vn',
               '-c:a', 'copy' if has_aac else 'aac',
               '-b:a', '192k', '-movflags', '+faststart', out_audio]
        res = subprocess.run(cmd, capture_output=True)
        if res.returncode == 0 and os.path.exists(out_audio) and os.path.getsize(out_audio) > 0:
            return out_audio
        return in_path

    has_h264 = 'video: h264' in info
    has_audio = 'audio:' in info
    has_aac = 'audio: aac' in info
    out_mp4 = os.path.join(tmpdir, 'mac_compatible.mp4')

    cmd = [ffmpeg_bin, '-y', '-i', in_path]
    if has_h264:
        cmd += ['-c:v', 'copy']
    else:
        cmd += ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '22']

    if not has_audio:
        cmd += ['-an']
    elif has_aac:
        cmd += ['-c:a', 'copy']
    else:
        cmd += ['-c:a', 'aac', '-b:a', '192k']

    cmd += ['-movflags', '+faststart', out_mp4]
    res = subprocess.run(cmd, capture_output=True)
    if res.returncode == 0 and os.path.exists(out_mp4) and os.path.getsize(out_mp4) > 0:
        return out_mp4
    return in_path


def _download_ytdlp_response(target_url, filename, format_id=None, inline=False):
    ytdlp_bin = _find_ytdlp_bin()
    if not ytdlp_bin and yt_dlp is None:
        return Response('İndirme için yt-dlp gerekli', status=500, mimetype='text/plain')
    tmpdir = tempfile.mkdtemp(prefix='misacon_dl_')
    want_audio = filename.lower().endswith(('.m4a', '.mp3', '.aac', '.wav'))
    out_tmpl = os.path.join(tmpdir, 'media.%(ext)s')
    ffmpeg_bin = _find_ffmpeg()
    fmt = format_id or ('bestaudio[ext=m4a]/bestaudio' if want_audio else 'bestvideo[vcodec^=avc1]+bestaudio[ext=m4a]/best')
    try:
        if ytdlp_bin:
            cmd = [
                ytdlp_bin, '--no-playlist', '--no-warnings', '--quiet',
                '-f', fmt,
                '--merge-output-format', 'mp4',
                '-o', out_tmpl,
            ]
            if ffmpeg_bin:
                cmd += ['--ffmpeg-location', ffmpeg_bin]
            cmd.append(target_url)
            res = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
            if res.returncode != 0:
                raise RuntimeError((res.stderr or res.stdout or 'yt-dlp indirme hatası').strip())
        else:
            opts = {
                'quiet': True,
                'no_warnings': True,
                'outtmpl': out_tmpl,
                'format': fmt,
                'merge_output_format': 'mp4',
                'extractor_args': {'youtube': {'player_client': ['android']}},
            }
            if ffmpeg_bin:
                opts['ffmpeg_location'] = ffmpeg_bin
            with yt_dlp.YoutubeDL(opts) as ydl:
                ydl.download([target_url])
        files = [f for f in os.listdir(tmpdir) if not f.endswith('.part') and not f.endswith('.ytdl')]
        if not files:
            raise RuntimeError('Medya akışı indirilemedi')
        out_path = os.path.join(tmpdir, sorted(files, key=lambda n: os.path.getsize(os.path.join(tmpdir, n)), reverse=True)[0])
        out_path = _ensure_mac_compatible(ffmpeg_bin, out_path, tmpdir, want_audio=want_audio)
        size = os.path.getsize(out_path)
    except Exception as exc:
        shutil.rmtree(tmpdir, ignore_errors=True)
        return Response(f'İndirme hatası: {exc}', status=500, mimetype='text/plain')

    headers = {'Content-Length': str(size)}
    if not inline:
        encoded = quote(filename)
        headers['Content-Disposition'] = f'attachment; filename="{encoded}"; filename*=UTF-8\'\'{encoded}'

    ext = os.path.splitext(out_path)[1].lower()
    ctype = 'audio/mp4' if ext == '.m4a' else ('audio/mpeg' if ext == '.mp3' else 'video/mp4')

    def generate():
        try:
            with open(out_path, 'rb') as f:
                while True:
                    chunk = f.read(64 * 1024)
                    if not chunk:
                        break
                    yield chunk
        finally:
            shutil.rmtree(tmpdir, ignore_errors=True)

    return Response(generate(), headers=headers, content_type=ctype)


@app.route('/api/proxy-download')
def proxy_download():
    url = request.args.get('url')
    source_url = request.args.get('source_url')
    format_id = request.args.get('format_id')
    inline = request.args.get('inline') == '1'
    filename = request.args.get('filename') or 'misacon_download.mp4'
    if not url and not source_url:
        return Response('URL parametresi eksik', status=400, mimetype='text/plain')
    try:
        if source_url:
            return _download_ytdlp_response(source_url, filename, format_id=format_id, inline=inline)
        parsed = urlparse(url)
        if parsed.path.lower().endswith('.m3u8'):
            return _download_ytdlp_response(url, filename, inline=inline)
        host = parsed.netloc.lower()
        if 'googlevideo' in host or 'youtube' in host:
            referer = 'https://www.youtube.com/'
        elif 'cdninstagram' in host or 'fbcdn' in host or 'instagram' in host:
            referer = 'https://www.instagram.com/'
        elif 'kick' in host:
            referer = 'https://kick.com/'
        elif 'tiktok' in host:
            referer = 'https://www.tiktok.com/'
        else:
            referer = f'{parsed.scheme}://{parsed.netloc}/'
        upstream = requests.get(url, stream=True, timeout=20,
                                headers={'User-Agent': USER_AGENT, 'Referer': referer})
        upstream.raise_for_status()
    except Exception as exc:
        return Response(f'İndirme hatası: {exc}', status=500, mimetype='text/plain')

    encoded = quote(filename)
    headers = {'Content-Disposition': f'attachment; filename="{encoded}"; filename*=UTF-8\'\'{encoded}'}
    if upstream.headers.get('content-length'):
        headers['Content-Length'] = upstream.headers['content-length']

    def generate():
        try:
            for chunk in upstream.iter_content(chunk_size=64 * 1024):
                if chunk:
                    yield chunk
        finally:
            upstream.close()

    return Response(generate(), headers=headers,
                    content_type=upstream.headers.get('content-type') or 'video/mp4')


# --------------------------------------------------------------------------
# Görsel dönüştürme (Pillow)
# --------------------------------------------------------------------------
FORMAT_MAP = {'JPG': 'JPEG', 'JPEG': 'JPEG', 'PNG': 'PNG', 'WEBP': 'WEBP',
              'BMP': 'BMP', 'GIF': 'GIF', 'ICO': 'ICO'}
MIME_MAP = {'JPEG': 'image/jpeg', 'PNG': 'image/png', 'WEBP': 'image/webp',
            'BMP': 'image/bmp', 'GIF': 'image/gif', 'ICO': 'image/x-icon'}


def parse_hex(value):
    value = (value or '').lstrip('#')
    if re.fullmatch(r'[0-9a-fA-F]{6}', value):
        return tuple(int(value[i:i + 2], 16) for i in (0, 2, 4))
    return (255, 255, 255)


@app.route('/api/convert-image', methods=['POST'])
def convert_image():
    file = request.files.get('file')
    if not file:
        return jsonify({'error': 'Dosya yüklenmedi'}), 400
    try:
        fmt = FORMAT_MAP.get((request.form.get('target_format') or 'JPEG').upper(), 'JPEG')
        quality = max(10, min(100, int(float(request.form.get('quality') or 92))))
        scale = float(request.form.get('scale') or 1)
        img = Image.open(file.stream)
        img.load()
        if ImageOps is not None:
            img = ImageOps.exif_transpose(img)

        rotate = int(float(request.form.get('rotate') or 0)) % 360
        if rotate == 90:
            img = img.transpose(Image.ROTATE_270)
        elif rotate == 180:
            img = img.transpose(Image.ROTATE_180)
        elif rotate == 270:
            img = img.transpose(Image.ROTATE_90)

        flip = (request.form.get('flip') or 'none').lower()
        if flip == 'h':
            img = img.transpose(Image.FLIP_LEFT_RIGHT)
        elif flip == 'v':
            img = img.transpose(Image.FLIP_TOP_BOTTOM)

        if 0.05 < scale <= 4.0 and scale != 1:
            w = max(1, round(img.width * scale))
            h = max(1, round(img.height * scale))
            img = img.resize((w, h), Image.LANCZOS)

        if fmt in ('JPEG', 'BMP'):
            if img.mode in ('RGBA', 'LA', 'P'):
                rgba = img.convert('RGBA')
                bg = Image.new('RGB', rgba.size, parse_hex(request.form.get('bg_color')))
                bg.paste(rgba, mask=rgba.split()[-1])
                img = bg
            elif img.mode != 'RGB':
                img = img.convert('RGB')

        out = io.BytesIO()
        save_kwargs = {}
        if fmt in ('JPEG', 'WEBP'):
            save_kwargs = {'quality': quality, 'optimize': True}
        elif fmt == 'PNG':
            save_kwargs = {'optimize': True}
        elif fmt == 'ICO':
            img.thumbnail((256, 256), Image.LANCZOS)
            save_kwargs = {'sizes': [img.size]}
        img.save(out, format=fmt, **save_kwargs)
        out.seek(0)

        ext = fmt.lower()
        if ext == 'jpeg':
            ext = 'jpg'
        base = os.path.splitext(file.filename or 'image')[0]
        return send_file(out, mimetype=MIME_MAP[fmt], as_attachment=True,
                         download_name=f'{base}_converted.{ext}')
    except Exception as exc:
        return jsonify({'error': f'Görsel dönüştürme başarısız: {exc}'}), 500


@app.route('/api/image/ocr', methods=['POST'])
def image_ocr():
    file = request.files.get('file')
    if not file:
        return jsonify({'error': 'Görsel yüklenmedi.'}), 400
    if Image is None:
        return jsonify({'error': 'OCR için Pillow gerekli.'}), 500
    tmp_path = None
    try:
        img = Image.open(file.stream)
        img.load()
        if ImageOps is not None:
            img = ImageOps.exif_transpose(img)
        if img.mode not in ('RGB', 'RGBA'):
            img = img.convert('RGB')
        with tempfile.NamedTemporaryFile(suffix='.png', delete=False) as tf:
            tmp_path = tf.name
        img.save(tmp_path, format='PNG')

        ocr_mac = os.path.join(BASE_DIR, 'bin', 'ocr_mac')
        text = ''
        if os.path.exists(ocr_mac):
            res = subprocess.run([ocr_mac, tmp_path], capture_output=True, text=True, timeout=60)
            if res.returncode != 0:
                raise RuntimeError(res.stderr.strip() or 'macOS OCR hatası')
            text = res.stdout.strip()
        elif shutil.which('tesseract'):
            res = subprocess.run(['tesseract', tmp_path, 'stdout', '-l', 'tur+eng'], capture_output=True, text=True, timeout=60)
            if res.returncode != 0:
                raise RuntimeError(res.stderr.strip() or 'Tesseract OCR hatası')
            text = res.stdout.strip()
        else:
            return jsonify({'error': 'Sistemde OCR motoru bulunamadı.'}), 500

        return jsonify({
            'success': True,
            'text': text,
            'lines': len([l for l in text.splitlines() if l.strip()]),
            'chars': len(text),
        })
    except Exception as exc:
        return jsonify({'error': f'Metin okunamadı: {exc}'}), 500
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except Exception:
                pass


# --------------------------------------------------------------------------
# PDF Araçları (PyMuPDF / fitz)
# --------------------------------------------------------------------------
def _parse_page_ranges(spec, total_pages):
    """'1-3, 5, 7-9' biçimindeki 1-tabanlı sayfa aralığını 0-tabanlı indeks listesine çevirir."""
    spec = (spec or '').strip().lower()
    if not spec:
        return list(range(total_pages))
    if spec in ('odd', 'tek'):
        return [i for i in range(total_pages) if (i + 1) % 2 == 1]
    if spec in ('even', 'cift', 'çift'):
        return [i for i in range(total_pages) if (i + 1) % 2 == 0]
    pages = []
    seen = set()
    for part in spec.split(','):
        part = part.strip()
        if not part:
            continue
        if '-' in part:
            a_s, b_s = part.split('-', 1)
            try:
                a, b = int(a_s.strip()), int(b_s.strip())
            except ValueError:
                continue
            step = 1 if a <= b else -1
            for p in range(a, b + step, step):
                idx = p - 1
                if 0 <= idx < total_pages and idx not in seen:
                    seen.add(idx)
                    pages.append(idx)
        else:
            try:
                idx = int(part) - 1
            except ValueError:
                continue
            if 0 <= idx < total_pages and idx not in seen:
                seen.add(idx)
                pages.append(idx)
    return pages


@app.route('/api/pdf/inspect', methods=['POST'])
def pdf_inspect():
    if fitz is None:
        return jsonify({'error': 'PDF araçları için PyMuPDF gerekli.'}), 500
    file = request.files.get('file')
    if not file:
        return jsonify({'error': 'PDF dosyası yüklenmedi.'}), 400
    raw = file.read()
    password = request.form.get('password') or ''
    try:
        doc = fitz.open(stream=raw, filetype='pdf')
        needs_pass = doc.needs_pass
        if needs_pass:
            if not password or not doc.authenticate(password):
                return jsonify({
                    'success': True,
                    'encrypted': True,
                    'locked': True,
                    'size': len(raw),
                    'filename': file.filename or 'belge.pdf',
                })
        words = 0
        chars = 0
        images_count = 0
        for page in doc:
            txt = page.get_text('text') or ''
            words += len(txt.split())
            chars += len(txt)
            images_count += len(page.get_images(full=False))
        first_rect = doc[0].rect if len(doc) > 0 else None
        meta = doc.metadata or {}
        info = {
            'success': True,
            'encrypted': needs_pass,
            'locked': False,
            'filename': file.filename or 'belge.pdf',
            'size': len(raw),
            'pages': len(doc),
            'word_count': words,
            'char_count': chars,
            'images_count': images_count,
            'dimensions': f'{round(first_rect.width)} × {round(first_rect.height)} pt' if first_rect else '-',
            'metadata': {k: v for k, v in meta.items() if v},
        }
        doc.close()
        return jsonify(info)
    except Exception as exc:
        return jsonify({'error': f'PDF incelenemedi: {exc}'}), 500


@app.route('/api/pdf/process', methods=['POST'])
def pdf_process():
    if fitz is None:
        return jsonify({'error': 'PDF araçları için PyMuPDF gerekli.'}), 500
    file = request.files.get('file')
    if not file:
        return jsonify({'error': 'PDF dosyası yüklenmedi.'}), 400
    action = (request.form.get('action') or '').strip()
    raw = file.read()
    base = os.path.splitext(file.filename or 'belge')[0]
    password = request.form.get('password') or ''

    try:
        doc = fitz.open(stream=raw, filetype='pdf')
        if doc.needs_pass:
            if not password or not doc.authenticate(password):
                doc.close()
                return jsonify({'error': 'PDF parola korumalı. Doğru parolayı girin.'}), 400

        total = len(doc)
        pages_spec = request.form.get('pages') or ''

        if action == 'to_text':
            parts = [f'--- Sayfa {i + 1} ---\n{doc[i].get_text("text")}' for i in range(total)]
            text = '\n\n'.join(parts).strip()
            doc.close()
            return jsonify({'success': True, 'text': text, 'pages': total})

        if action == 'to_html':
            parts = [doc[i].get_text('html') for i in range(total)]
            html_out = '<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>' + base + '</title></head><body>' + '\n<hr>\n'.join(parts) + '</body></html>'
            doc.close()
            return jsonify({'success': True, 'html': html_out, 'pages': total})

        if action == 'to_images':
            img_fmt = (request.form.get('img_format') or 'png').lower()
            if img_fmt not in ('png', 'jpg', 'jpeg', 'webp'):
                img_fmt = 'png'
            dpi = max(72, min(300, int(float(request.form.get('dpi') or 150))))
            zoom = dpi / 72.0
            mat = fitz.Matrix(zoom, zoom)
            indices = _parse_page_ranges(pages_spec, total) or list(range(total))
            zbuf = io.BytesIO()
            with zipfile.ZipFile(zbuf, 'w', zipfile.ZIP_DEFLATED) as zf:
                for idx in indices:
                    pix = doc[idx].get_pixmap(matrix=mat, alpha=False)
                    if img_fmt in ('jpg', 'jpeg') and Image is not None:
                        im = Image.frombytes('RGB', [pix.width, pix.height], pix.samples)
                        ibuf = io.BytesIO()
                        im.save(ibuf, format='JPEG', quality=90, optimize=True)
                        zf.writestr(f'{base}_sayfa_{idx + 1}.jpg', ibuf.getvalue())
                    elif img_fmt == 'webp' and Image is not None:
                        im = Image.frombytes('RGB', [pix.width, pix.height], pix.samples)
                        ibuf = io.BytesIO()
                        im.save(ibuf, format='WEBP', quality=90)
                        zf.writestr(f'{base}_sayfa_{idx + 1}.webp', ibuf.getvalue())
                    else:
                        zf.writestr(f'{base}_sayfa_{idx + 1}.png', pix.tobytes('png'))
            doc.close()
            zbuf.seek(0)
            return send_file(zbuf, mimetype='application/zip', as_attachment=True,
                             download_name=f'{base}_gorseller.zip')

        if action == 'split_pages':
            zbuf = io.BytesIO()
            with zipfile.ZipFile(zbuf, 'w', zipfile.ZIP_DEFLATED) as zf:
                for i in range(total):
                    out_doc = fitz.open()
                    out_doc.insert_pdf(doc, from_page=i, to_page=i)
                    zf.writestr(f'{base}_sayfa_{i + 1}.pdf', out_doc.tobytes(deflate=True))
                    out_doc.close()
            doc.close()
            zbuf.seek(0)
            return send_file(zbuf, mimetype='application/zip', as_attachment=True,
                             download_name=f'{base}_sayfalar.zip')

        if action == 'extract':
            indices = _parse_page_ranges(pages_spec, total)
            if not indices:
                doc.close()
                return jsonify({'error': 'Geçerli bir sayfa aralığı girin (örn: 1-3, 5).'}), 400
            out_doc = fitz.open()
            for idx in indices:
                out_doc.insert_pdf(doc, from_page=idx, to_page=idx)
            data = out_doc.tobytes(deflate=True, garbage=3)
            out_doc.close()
            doc.close()
            return send_file(io.BytesIO(data), mimetype='application/pdf', as_attachment=True,
                             download_name=f'{base}_secili.pdf')

        if action == 'delete':
            to_del = set(_parse_page_ranges(pages_spec, total))
            keep = [i for i in range(total) if i not in to_del]
            if not keep:
                doc.close()
                return jsonify({'error': 'Tüm sayfalar silinemez; en az 1 sayfa kalmalı.'}), 400
            out_doc = fitz.open()
            for idx in keep:
                out_doc.insert_pdf(doc, from_page=idx, to_page=idx)
            data = out_doc.tobytes(deflate=True, garbage=3)
            out_doc.close()
            doc.close()
            return send_file(io.BytesIO(data), mimetype='application/pdf', as_attachment=True,
                             download_name=f'{base}_duzenlenmis.pdf')

        if action == 'rotate':
            angle = int(float(request.form.get('angle') or 90)) % 360
            indices = _parse_page_ranges(pages_spec, total)
            for idx in indices:
                page = doc[idx]
                page.set_rotation((page.rotation + angle) % 360)
            data = doc.tobytes(deflate=True)
            doc.close()
            return send_file(io.BytesIO(data), mimetype='application/pdf', as_attachment=True,
                             download_name=f'{base}_dondurulmus.pdf')

        if action == 'reverse':
            out_doc = fitz.open()
            for idx in range(total - 1, -1, -1):
                out_doc.insert_pdf(doc, from_page=idx, to_page=idx)
            data = out_doc.tobytes(deflate=True, garbage=3)
            out_doc.close()
            doc.close()
            return send_file(io.BytesIO(data), mimetype='application/pdf', as_attachment=True,
                             download_name=f'{base}_ters.pdf')

        if action == 'compress':
            data = doc.tobytes(garbage=4, deflate=True, clean=True)
            doc.close()
            return send_file(io.BytesIO(data), mimetype='application/pdf', as_attachment=True,
                             download_name=f'{base}_sikistirilmis.pdf')

        if action == 'strip_metadata':
            doc.set_metadata({})
            data = doc.tobytes(garbage=4, deflate=True)
            doc.close()
            return send_file(io.BytesIO(data), mimetype='application/pdf', as_attachment=True,
                             download_name=f'{base}_temiz.pdf')

        if action == 'watermark':
            wm_text = (request.form.get('text') or 'MISACON').strip()
            for page in doc:
                r = page.rect
                page.insert_text(
                    fitz.Point(r.width * 0.15, r.height * 0.52),
                    wm_text,
                    fontsize=max(24, min(64, r.width / 10)),
                    color=(0.75, 0.25, 0.18),
                    overlay=True,
                )
            data = doc.tobytes(deflate=True)
            doc.close()
            return send_file(io.BytesIO(data), mimetype='application/pdf', as_attachment=True,
                             download_name=f'{base}_filigranli.pdf')

        if action == 'page_numbers':
            for i, page in enumerate(doc):
                r = page.rect
                page.insert_text(
                    fitz.Point(r.width / 2 - 14, r.height - 22),
                    f'{i + 1} / {total}',
                    fontsize=10,
                    color=(0.35, 0.35, 0.35),
                    overlay=True,
                )
            data = doc.tobytes(deflate=True)
            doc.close()
            return send_file(io.BytesIO(data), mimetype='application/pdf', as_attachment=True,
                             download_name=f'{base}_numarali.pdf')

        if action == 'protect':
            new_pass = request.form.get('new_password') or ''
            if not new_pass:
                doc.close()
                return jsonify({'error': 'Yeni parola boş olamaz.'}), 400
            perm = fitz.PDF_PERM_PRINT | fitz.PDF_PERM_COPY | fitz.PDF_PERM_ACCESSIBILITY
            data = doc.tobytes(encryption=fitz.PDF_ENCRYPT_AES_256, user_pw=new_pass, owner_pw=new_pass, permissions=perm)
            doc.close()
            return send_file(io.BytesIO(data), mimetype='application/pdf', as_attachment=True,
                             download_name=f'{base}_sifreli.pdf')

        if action == 'unlock':
            data = doc.tobytes(encryption=fitz.PDF_ENCRYPT_NONE, deflate=True)
            doc.close()
            return send_file(io.BytesIO(data), mimetype='application/pdf', as_attachment=True,
                             download_name=f'{base}_kilitsiz.pdf')

        doc.close()
        return jsonify({'error': f'Bilinmeyen PDF işlemi: {action}'}), 400
    except Exception as exc:
        return jsonify({'error': f'PDF işlemi başarısız: {exc}'}), 500


# --------------------------------------------------------------------------
# Belge ayrıştırma
# --------------------------------------------------------------------------
W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
TEXT_EXTS = {'txt', 'md', 'markdown', 'csv', 'rtf', 'json', 'html', 'htm'}


def docx_paragraph(p):
    style = p.find(f'{W}pPr/{W}pStyle')
    style_val = (style.get(f'{W}val') if style is not None else '') or ''
    sl = style_val.lower()
    runs, text = [], []
    for r in p.iter(f'{W}r'):
        t = ''.join(node.text or '' for node in r.iter(f'{W}t'))
        if not t:
            continue
        rpr = r.find(f'{W}rPr')
        bold = rpr is not None and rpr.find(f'{W}b') is not None
        italic = rpr is not None and rpr.find(f'{W}i') is not None
        runs.append({'text': t, 'bold': bold, 'italic': italic})
        text.append(t)
    full = ''.join(text).strip()
    if not full:
        return None
    if any(k in sl for k in ('heading', 'baslik', 'title', 'subtitle')):
        level = 2 if '2' in sl else 3 if '3' in sl else 1
        return {'type': 'heading', 'level': level, 'text': full}
    return {'type': 'paragraph', 'text': full, 'runs': runs}


def parse_docx(raw):
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        root = ET.fromstring(z.read('word/document.xml'))
    body = root.find(f'{W}body')
    elements = []
    for child in list(body) if body is not None else []:
        if child.tag == f'{W}p':
            el = docx_paragraph(child)
            if el:
                elements.append(el)
        elif child.tag == f'{W}tbl':
            rows = []
            for tr in child.iter(f'{W}tr'):
                rows.append([''.join(t.text or '' for t in tc.iter(f'{W}t')).strip()
                             for tc in tr.findall(f'{W}tc')])
            if rows:
                elements.append({'type': 'table', 'rows': rows})
    return elements


def parse_text_lines(text):
    elements = []
    for line in text.splitlines():
        s = line.strip()
        if not s:
            continue
        if s.startswith('#'):
            level = min(3, len(s) - len(s.lstrip('#')))
            elements.append({'type': 'heading', 'level': level, 'text': s.lstrip('#').strip()})
        elif 4 <= len(s) <= 49 and s.upper() == s and any(c.isalpha() for c in s):
            elements.append({'type': 'heading', 'level': 1, 'text': s})
        else:
            elements.append({'type': 'paragraph', 'text': s})
    return elements


def count_words(elements):
    total = 0
    for el in elements:
        if el['type'] == 'table':
            total += sum(len(c.split()) for row in el['rows'] for c in row)
        else:
            total += len(el['text'].split())
    return total


@app.route('/api/convert-document', methods=['POST'])
def convert_document():
    file = request.files.get('file')
    if not file:
        return jsonify({'error': 'Dosya yüklenmedi'}), 400
    filename = file.filename or 'belge'
    base, ext = os.path.splitext(filename)
    ext = ext.lstrip('.').lower()
    if ext != 'docx' and ext not in TEXT_EXTS:
        return jsonify({'error': f'Desteklenmeyen dosya formatı ({ext}). '
                                 'DOCX, TXT, MD, CSV, RTF, JSON veya HTML yükleyin.'}), 400
    try:
        raw = file.read()
        if ext == 'docx':
            elements = parse_docx(raw)
        else:
            text = None
            for enc in ('utf-8', 'utf-8-sig', 'windows-1254', 'iso-8859-9', 'latin-1'):
                try:
                    text = raw.decode(enc)
                    break
                except UnicodeDecodeError:
                    continue
            elements = parse_text_lines(text or '')
        char_count = sum(len(e.get('text', '')) for e in elements)
        return jsonify({'success': True, 'data': {
            'filename': filename, 'ext': ext, 'title': base, 'elements': elements,
            'word_count': count_words(elements), 'char_count': char_count,
        }})
    except Exception as exc:
        return jsonify({'error': f'Belge işlenirken hata oluştu: {exc}'}), 500


# --------------------------------------------------------------------------
# Çalışma Takibi Kayıtları (saves/ klasörüne kirito_data.json & Telegram API)
# --------------------------------------------------------------------------
SAVES_DIR = os.path.join(BASE_DIR, 'saves')
BACKUPS_DIR = os.path.join(SAVES_DIR, 'backups')
CASAOS_DIR = os.path.join(BASE_DIR, 'casaos_app')
CASAOS_BACKUPS_DIR = os.path.join(CASAOS_DIR, 'backups')
OLDSITE_DIR = os.path.join(BASE_DIR, 'oldsite')
OLDSITE_BACKUPS_DIR = os.path.join(OLDSITE_DIR, 'backups')

os.makedirs(SAVES_DIR, exist_ok=True)
os.makedirs(BACKUPS_DIR, exist_ok=True)
if os.path.exists(CASAOS_DIR):
    os.makedirs(CASAOS_BACKUPS_DIR, exist_ok=True)
if os.path.exists(OLDSITE_DIR):
    os.makedirs(OLDSITE_BACKUPS_DIR, exist_ok=True)

DAYS_TR = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"]
DAYS_SHORT_TR = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"]


def get_telegram_config():
    """Çalışma anında .env veya ortam değişkenlerinden Telegram bilgilerini alır."""
    token = os.environ.get('TELEGRAM_BOT_TOKEN', '').strip()
    raw_ids = os.environ.get('TELEGRAM_CHAT_IDS', '').strip()
    chat_ids = [cid.strip() for cid in raw_ids.split(',') if cid.strip()]
    return token, chat_ids


def send_telegram_message(text):
    """Telegram bot üzerinden tüm kayıtlı chat_id'lere mesaj gönderir."""
    token, chat_ids = get_telegram_config()
    if not token or not chat_ids:
        return False, ["Bot token veya chat id bulunamadı (.env dosyasını kontrol edin)."]
    url = f"https://api.telegram.org/bot{token}/sendMessage"
    success_count = 0
    errors = []
    for chat_id in chat_ids:
        try:
            resp = requests.post(url, data={'chat_id': chat_id, 'text': text}, timeout=8)
            if resp.status_code == 200:
                success_count += 1
            else:
                errors.append(f"{chat_id}: {resp.status_code} {resp.text}")
        except Exception as exc:
            errors.append(f"{chat_id}: {exc}")
    return success_count > 0, errors


def _tracker_user():
    raw = (session.get('username') or 'kirito').strip().lower()
    clean = re.sub(r'[^a-z0-9_-]', '', raw)
    return clean or 'kirito'


def _tracker_filename(user):
    return f"{user}_data.json"


@app.route('/api/tracker/save', methods=['POST'])
def save_tracker():
    try:
        user = _tracker_user()
        data_filename = _tracker_filename(user)
        is_legacy_kirito = (user == 'kirito')

        payload = request.get_json(force=True, silent=True)
        if payload is None:
            return jsonify({'success': False, 'error': 'Geçersiz veri gönderildi.'}), 400

        # inputs: 28 elemanlı diziye dönüştür
        if isinstance(payload, list):
            new_data = payload
        elif isinstance(payload, dict):
            if 'inputs' in payload and isinstance(payload['inputs'], list):
                new_data = payload['inputs']
            elif 'cells' in payload and isinstance(payload['cells'], dict):
                new_data = []
                for w in range(4):
                    for d in range(7):
                        new_data.append(payload['cells'].get(f"c{w}-{d}", ""))
            else:
                new_data = payload.get('data', [])
        else:
            new_data = []

        if len(new_data) < 28:
            new_data = list(new_data) + [''] * (28 - len(new_data))
        new_data = [str(x).strip() if x is not None else '' for x in new_data[:28]]

        # Mevcut veriyi oku (değişiklikleri tespit etmek için)
        primary_file = os.path.join(SAVES_DIR, data_filename)
        source_old = primary_file
        if is_legacy_kirito and not os.path.exists(primary_file):
            if os.path.exists(os.path.join(CASAOS_DIR, 'kirito_data.json')):
                source_old = os.path.join(CASAOS_DIR, 'kirito_data.json')
            elif os.path.exists(os.path.join(OLDSITE_DIR, 'kirito_data.json')):
                source_old = os.path.join(OLDSITE_DIR, 'kirito_data.json')

        old_data = []
        if os.path.exists(source_old):
            try:
                with open(source_old, 'r', encoding='utf-8') as f:
                    raw_old = json.load(f)
                    if isinstance(raw_old, list):
                        old_data = [str(x).strip() if x is not None else '' for x in raw_old]
            except Exception:
                old_data = []

        # Değişiklikleri tespit et
        changes = []
        count = max(len(new_data), len(old_data), 28)
        for i in range(count):
            old_val = (old_data[i] if i < len(old_data) else '').strip()
            new_val = (new_data[i] if i < len(new_data) else '').strip()
            old_clean = '-' if not old_val else old_val
            new_clean = '-' if not new_val else new_val
            if old_clean != new_clean:
                week_num = (i // 7) + 1
                day_name = DAYS_TR[i % 7]
                changes.append(f"{week_num}. Hafta {day_name}: {old_clean} ➡️ {new_clean}")

        # Kullanıcıya özel veri dosyasına kaydet (saves/ ve kirito için varsa casaos_app/)
        with open(primary_file, 'w', encoding='utf-8') as f:
            json.dump(new_data, f, ensure_ascii=False)

        if is_legacy_kirito and os.path.exists(CASAOS_DIR):
            try:
                with open(os.path.join(CASAOS_DIR, 'kirito_data.json'), 'w', encoding='utf-8') as f:
                    json.dump(new_data, f, ensure_ascii=False)
            except Exception:
                pass

        if is_legacy_kirito and os.path.exists(OLDSITE_DIR):
            try:
                with open(os.path.join(OLDSITE_DIR, 'kirito_data.json'), 'w', encoding='utf-8') as f:
                    json.dump(new_data, f, ensure_ascii=False)
            except Exception:
                pass

        # Tarihli yedek oluştur (backups/<user>_data_YYYY-MM-DD.json)
        now = datetime.datetime.now()
        date_str = now.strftime('%Y-%m-%d')
        time_str = now.strftime('%H:%M:%S')
        backup_filename = f"{user}_data_{date_str}.json"

        with open(os.path.join(BACKUPS_DIR, backup_filename), 'w', encoding='utf-8') as f:
            json.dump(new_data, f, ensure_ascii=False)

        if is_legacy_kirito and os.path.exists(CASAOS_BACKUPS_DIR):
            try:
                with open(os.path.join(CASAOS_BACKUPS_DIR, backup_filename), 'w', encoding='utf-8') as f:
                    json.dump(new_data, f, ensure_ascii=False)
            except Exception:
                pass

        if is_legacy_kirito and os.path.exists(OLDSITE_BACKUPS_DIR):
            try:
                with open(os.path.join(OLDSITE_BACKUPS_DIR, backup_filename), 'w', encoding='utf-8') as f:
                    json.dump(new_data, f, ensure_ascii=False)
            except Exception:
                pass

        # Telegram bildirimi gönder
        if changes:
            changes_text = "\n".join(changes)
        else:
            changes_text = "Kayıt yapıldı ancak saatlerde bir değişiklik yapılmadı."

        message = (
            f"{user.capitalize()} Takvimi Güncellendi!\n\n"
            f"Tarih: {date_str} {time_str}\n\n"
            f"YAPILAN DEĞİŞİKLİKLER:\n{changes_text}"
        )

        telegram_ok, tg_err = send_telegram_message(message)

        return jsonify({
            'success': True,
            'filename': data_filename,
            'path': f'saves/{data_filename}',
            'backup': f"saves/backups/{backup_filename}",
            'changes_count': len(changes),
            'telegram_sent': telegram_ok,
            'telegram_errors': tg_err if not telegram_ok else [],
            'saved_at': f"{date_str} {time_str}"
        })
    except Exception as exc:
        return jsonify({'success': False, 'error': str(exc)}), 500


@app.route('/api/tracker/load', methods=['GET'])
def load_tracker():
    try:
        user = _tracker_user()
        data_filename = _tracker_filename(user)
        primary_file = os.path.join(SAVES_DIR, data_filename)
        source_file = primary_file
        if user == 'kirito' and not os.path.exists(primary_file):
            if os.path.exists(os.path.join(CASAOS_DIR, 'kirito_data.json')):
                source_file = os.path.join(CASAOS_DIR, 'kirito_data.json')
            elif os.path.exists(os.path.join(OLDSITE_DIR, 'kirito_data.json')):
                source_file = os.path.join(OLDSITE_DIR, 'kirito_data.json')

        if not os.path.exists(source_file):
            return jsonify({'success': False, 'exists': False, 'filename': data_filename, 'message': 'Kayıt dosyası bulunamadı.'}), 404

        with open(source_file, 'r', encoding='utf-8') as f:
            data = json.load(f)

        return jsonify({'success': True, 'exists': True, 'filename': data_filename, 'data': data})
    except Exception as exc:
        return jsonify({'success': False, 'error': str(exc)}), 500


@app.route('/api/tracker/send-telegram', methods=['POST'])
def send_tracker_telegram():
    try:
        user = _tracker_user()
        data_filename = _tracker_filename(user)
        payload = request.get_json(force=True, silent=True) or {}
        inputs = payload.get('inputs', [])
        totals = payload.get('totals', [])
        grand_total = payload.get('grandTotal', '0.00')

        if len(inputs) < 28:
            primary_file = os.path.join(SAVES_DIR, data_filename)
            if os.path.exists(primary_file):
                with open(primary_file, 'r', encoding='utf-8') as f:
                    inputs = json.load(f)

        message = f"📊 {user.upper()} TAKVIMI GUNCEL DURUM\n\n"
        for w in range(4):
            message += f"{w + 1}. Hafta:\n"
            week_parts = []
            for d in range(7):
                idx = w * 7 + d
                val = (inputs[idx] if idx < len(inputs) else '').strip()
                if not val:
                    val = "-"
                week_parts.append(f"{DAYS_SHORT_TR[d]}: {val}")
            message += " | ".join(week_parts) + "\n"
            tot = totals[w] if w < len(totals) else '0.00'
            message += f"🔹 Toplam: {tot} Saat\n\n"

        message += f"🏆 AYLIK GENEL TOPLAM: {grand_total} Saat"

        ok, errors = send_telegram_message(message)
        if ok:
            return jsonify({'success': True, 'message': 'Telegram mesajı başarıyla gönderildi.'})
        else:
            return jsonify({'success': False, 'error': f"Telegram gönderilemedi: {'; '.join(errors)}"}), 500
    except Exception as exc:
        return jsonify({'success': False, 'error': str(exc)}), 500


@app.route('/api/tracker/saves', methods=['GET'])
def list_tracker_saves():
    try:
        user = _tracker_user()
        prefix = f"{user}_data"
        files = []
        if os.path.exists(SAVES_DIR):
            for name in sorted(os.listdir(SAVES_DIR)):
                if name.endswith('.json') and name.startswith(prefix):
                    fp = os.path.join(SAVES_DIR, name)
                    stat = os.stat(fp)
                    files.append({
                        'filename': name,
                        'size': stat.st_size,
                        'modified': datetime.datetime.fromtimestamp(stat.st_mtime).isoformat()
                    })
        return jsonify({'success': True, 'saves': files})
    except Exception as exc:
        return jsonify({'success': False, 'error': str(exc)}), 500


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=int(os.environ.get('PORT', 5055)), debug=False)
