"""量度淺色課程面板由半開吸附至全開後，第二次短拉的實際位移。"""

import argparse
import subprocess
from statistics import median


# 統一換算至 402 × 874 點，配合 action-sheet.md 的 85 點慢拉。
HEIGHT = 874
FPS = 30
HOLD = FPS // 3


def edge_positions(path):
    # 避開圓角及中央拉桿，在背景遮罩下尋找連續的淺色面板頂邊。
    command = [
        'ffmpeg', '-v', 'error', '-nostdin', '-i', path,
        '-vf', f'fps={FPS},scale=402:{HEIGHT},format=gray,crop=1:{HEIGHT}:70:0',
        '-f', 'rawvideo', '-',
    ]
    raw = subprocess.check_output(command)
    for start in range(0, len(raw), HEIGHT):
        frame = raw[start:start + HEIGHT]
        yield next((y for y in range(70, HEIGHT - 10) if min(frame[y:y + 10]) > 227), HEIGHT)


def check(positions):
    if len(positions) < 3 * HOLD:
        raise SystemExit('錄影太短，請保留半開、全開及短拉後的停頓。')
    compact = median(positions[:HOLD])
    if not 150 < compact < 500:
        raise SystemExit('未辨認到初始半開面板，請檢查錄影起點及主題。')

    # 要有停穩的全開畫面，避免將第一次上拉的過程當成第二次手勢。
    for end in range(2 * HOLD, len(positions)):
        window = positions[end - HOLD:end]
        if max(window) - min(window) <= 3 and 70 < min(window) < min(150, compact - 80):
            break
    else:
        raise SystemExit('未辨認到全開後的停頓，請檢查影像或展開手勢。')

    expanded = median(window)
    drag = [expanded, *positions[end:]]
    peak = max(drag) - expanded
    jump = max(b - a for a, b in zip(drag, drag[1:]))
    print(f'半開 {compact:g}，全開 {expanded:g}，短拉最大位移 {peak:g}，最大單幀下移 {jump:g} 點')
    if peak < 25:
        raise SystemExit('沒有量到足夠的下拉位移，請確認第二次手勢有帶動面板。')
    # 85 點 / 650 ms 的慢拉每幀約 4 點，容許取樣及手勢誤差。
    if jump > 35 or peak > 115:
        raise SystemExit('短拉出現跳位或位移過大，請逐幀查看第二次起手。')
    if any(abs(y - expanded) > 5 for y in drag[-HOLD:]):
        raise SystemExit('短拉後未停回全開位置。')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('recording', help='半開 → 全開 → 短拉回彈的本機錄影')
    check(list(edge_positions(parser.parse_args().recording)))
