"""Keeps the owner's data encrypted in the public repository.

data/vault.json holds every file in data/ (CSV and JSON), gzipped and encrypted with AES-256-GCM.
The key comes from the DATA_PASSWORD secret through PBKDF2-SHA256; the app derives the same key
in the browser from the password the owner types, so only the owner can read the data.

data/inbox.pub is a public key (X25519) derived from the same password. Anyone can encrypt rows
to it (scripts/vault.py seal), but only a holder of the password can open them. That is how Claude
adds Garmin data by hand without knowing the password: it commits sealed files to data/inbox/,
and the daily workflow opens them and upserts their rows.

  python scripts/vault.py open          # vault.json + inbox/*  ->  plain files in data/ (runner only)
  python scripts/vault.py close         # plain files in data/  ->  vault.json + inbox.pub; plain files removed
  python scripts/vault.py seal hrv.csv=/tmp/rows.csv ...  # CSV rows for a data file -> data/inbox/<time>.json, needs only inbox.pub
"""
import base64, csv, datetime as dt, gzip, io, json, os, sys
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey, X25519PublicKey
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

D = 'data/'
VAULT, PUB, INBOX = D + 'vault.json', D + 'inbox.pub', D + 'inbox/'
KEEP = {'vault.json', 'inbox.pub'}
ITER = 600_000
b64, unb64 = (lambda b: base64.b64encode(b).decode()), base64.b64decode


def password():
    p = os.environ.get('DATA_PASSWORD')
    if not p:
        sys.exit('DATA_PASSWORD is not set')
    return p.encode()


def pbkdf2(pw, salt):
    return PBKDF2HMAC(hashes.SHA256(), 32, salt, ITER).derive(pw)


def inbox_private(pw, salt):
    seed = HKDF(hashes.SHA256(), 32, salt, b'garmin-recovery inbox').derive(pw)
    return X25519PrivateKey.from_private_bytes(seed)


def plain_files():
    return sorted(f for f in os.listdir(D) if os.path.isfile(D + f) and f not in KEEP and f.endswith(('.csv', '.json')))


def upsert_csv(name, text):
    """Rows in text replace rows in data/name with the same first column; new rows are added."""
    new = list(csv.reader(io.StringIO(text)))
    if not new:
        return
    head, rows = new[0], new[1:]
    path = D + name
    if os.path.exists(path):
        with open(path, newline='') as f:
            old = list(csv.reader(f))
        ohead, orows = old[0], old[1:]
        for c in head:
            if c not in ohead:
                ohead.append(c)
                for r in orows:
                    r.append('')
        idx = {r[0]: i for i, r in enumerate(orows)}
        for r in rows:
            vals = dict(zip(head, r))
            row = orows[idx[r[0]]] if r[0] in idx else [''] * len(ohead)
            row += [''] * (len(ohead) - len(row))
            for c, v in vals.items():
                row[ohead.index(c)] = v
            if r[0] not in idx:
                orows.append(row)
        orows.sort(key=lambda r: r[0])
        head, rows = ohead, orows
    s = io.StringIO()
    csv.writer(s, lineterminator='\n').writerows([head] + rows)
    with open(path, 'w', newline='') as f:
        f.write(s.getvalue())


def cmd_open():
    if not os.path.exists(VAULT):
        print('No vault yet: the data files are still plain.')
        return
    pw = password()
    v = json.load(open(VAULT))
    salt = unb64(v['salt'])
    try:
        files = json.loads(gzip.decompress(AESGCM(pbkdf2(pw, salt)).decrypt(unb64(v['iv']), unb64(v['data']), None)))
    except InvalidTag:
        sys.exit('DATA_PASSWORD does not open data/vault.json')
    for name, text in files.items():
        with open(D + name, 'w', newline='') as f:
            f.write(text)
    print(f'Opened {len(files)} files')
    if os.path.isdir(INBOX):
        priv = inbox_private(pw, salt)
        for fn in sorted(os.listdir(INBOX)):
            box = json.load(open(INBOX + fn))
            shared = priv.exchange(X25519PublicKey.from_public_bytes(unb64(box['epk'])))
            k = HKDF(hashes.SHA256(), 32, None, b'garmin-recovery inbox key').derive(shared)
            parts = json.loads(gzip.decompress(AESGCM(k).decrypt(unb64(box['iv']), unb64(box['data']), None)))
            for name, text in parts.items():
                if name.endswith('.csv'):
                    upsert_csv(name, text)
            os.remove(INBOX + fn)
            print(f'Applied {fn}: {", ".join(parts)}')


def cmd_close():
    pw = password()
    old = json.load(open(VAULT)) if os.path.exists(VAULT) else None
    salt = unb64(old['salt']) if old else os.urandom(16)
    files = {f: open(D + f, newline='').read() for f in plain_files()}
    if not files:
        sys.exit('No data files to encrypt')
    iv = os.urandom(12)
    data = AESGCM(pbkdf2(pw, salt)).encrypt(iv, gzip.compress(json.dumps(files).encode(), mtime=0), None)
    with open(VAULT, 'w') as f:
        json.dump({'v': 1, 'kdf': 'PBKDF2-SHA256', 'iter': ITER, 'salt': b64(salt), 'iv': b64(iv), 'data': b64(data),
                   'updated': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:00Z')}, f)
    pub = inbox_private(pw, salt).public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
    with open(PUB, 'w') as f:
        f.write(b64(pub) + '\n')
    for name in files:
        os.remove(D + name)
    print(f'Encrypted {len(files)} files into {VAULT}')


def cmd_seal(paths):
    pub = X25519PublicKey.from_public_bytes(unb64(open(PUB).read().strip()))
    eph = X25519PrivateKey.generate()
    k = HKDF(hashes.SHA256(), 32, None, b'garmin-recovery inbox key').derive(eph.exchange(pub))
    parts = {}
    for arg in paths:
        name, _, path = arg.partition('=') if '=' in arg else (os.path.basename(arg), '', arg)
        parts[name] = open(path, newline='').read()
    iv = os.urandom(12)
    data = AESGCM(k).encrypt(iv, gzip.compress(json.dumps(parts).encode(), mtime=0), None)
    os.makedirs(INBOX, exist_ok=True)
    out = INBOX + dt.datetime.now(dt.timezone.utc).strftime('%Y%m%dT%H%M%S') + '.json'
    epk = eph.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
    with open(out, 'w') as f:
        json.dump({'v': 1, 'epk': b64(epk), 'iv': b64(iv), 'data': b64(data)}, f)
    print(f'Sealed {", ".join(parts)} into {out}')


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else ''
    if cmd == 'open':
        cmd_open()
    elif cmd == 'close':
        cmd_close()
    elif cmd == 'seal':
        cmd_seal(sys.argv[2:])
    else:
        sys.exit(__doc__)
