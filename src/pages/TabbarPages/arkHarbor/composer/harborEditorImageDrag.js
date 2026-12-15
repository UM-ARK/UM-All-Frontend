// 在編輯器的 WebView 內執行。拖動期間只移動預覽，放手才改正文。
export const IMAGE_DRAG_SCRIPT = String.raw`
    var imageDrag = null;

    function draggableImage(target) {
        if (!target || target.tagName !== "IMG" || target.closest("a, table, .ark-atom-map, [contenteditable=false]")) {
            return null;
        }
        var block = editorTopChild(target);
        return block && (block === target || block.nodeName === "P") ? target : null;
    }

    function positionImageDrop(drag) {
        var before = null;
        var lineY = editor.getBoundingClientRect().top;
        for (var block = editor.firstElementChild; block; block = block.nextElementSibling) {
            var rect = block.getBoundingClientRect();
            if (drag.y < rect.top + rect.height / 2) {
                before = block;
                lineY = rect.top;
                break;
            }
            lineY = rect.bottom;
        }
        drag.before = before;
        drag.line.style.top = Math.max(1, Math.min(window.innerHeight - 3, lineY)) + "px";
        drag.ghost.style.transform = "translate(" + drag.x + "px," + drag.y + "px) translate(-50%,-65%)";
    }

    function scrollImageDrag() {
        var drag = imageDrag;
        if (!drag || !drag.ghost) {
            return;
        }
        var distance = drag.y < 48 ? drag.y - 48 : Math.max(0, drag.y - window.innerHeight + 48);
        if (drag.moved && distance) {
            window.scrollBy(0, Math.max(-9, Math.min(9, distance / 5)));
            positionImageDrop(drag);
        }
        drag.frame = requestAnimationFrame(scrollImageDrag);
    }

    function finishImageDrag(commit) {
        var drag = imageDrag;
        if (!drag) {
            return;
        }
        imageDrag = null;
        clearTimeout(drag.timer);
        if (!drag.ghost) {
            return;
        }
        cancelAnimationFrame(drag.frame);
        drag.ghost.remove();
        drag.line.remove();
        drag.img.classList.remove("ark-drag-source");
        var source = editorTopChild(drag.img);
        if (!commit || !drag.moved || !source || (drag.before && drag.before.parentNode !== editor)) {
            return;
        }
        var standalone = source === drag.img || (!source.textContent.trim() && source.querySelectorAll("img, .ark-atom").length === 1);
        if (standalone && (drag.before === source || drag.before === source.nextElementSibling)) {
            return;
        }
        var paragraph = standalone && source !== drag.img ? source : document.createElement("p");
        if (paragraph !== source) {
            paragraph.appendChild(drag.img);
        }
        editor.insertBefore(paragraph, drag.before);
        ensureMediaTail();
        savedRange = null;
        postChange();
        postSelection();
    }

    editor.addEventListener("touchstart", function (event) {
        finishImageDrag(false);
        var img = draggableImage(event.target);
        if (!img || event.touches.length !== 1) {
            return;
        }
        var point = event.touches[0];
        var drag = { img: img, x: point.clientX, y: point.clientY };
        imageDrag = drag;
        drag.timer = setTimeout(function () {
            if (imageDrag !== drag || !editor.contains(img)) {
                return;
            }
            drag.ghost = img.cloneNode(false);
            drag.ghost.className = "ark-drag-ghost";
            drag.line = document.createElement("div");
            drag.line.className = "ark-drop-line";
            document.body.appendChild(drag.ghost);
            document.body.appendChild(drag.line);
            img.classList.add("ark-drag-source");
            positionImageDrop(drag);
            postMessage({ type: "imageDragStart" });
            scrollImageDrag();
        }, 380);
    }, { passive: true });

    editor.addEventListener("touchmove", function (event) {
        var drag = imageDrag;
        if (!drag) {
            return;
        }
        if (event.touches.length !== 1) {
            finishImageDrag(false);
            return;
        }
        var point = event.touches[0];
        var distance = Math.hypot(point.clientX - drag.x, point.clientY - drag.y);
        if (!drag.ghost) {
            if (distance > 8) {
                finishImageDrag(false);
            }
            return;
        }
        event.preventDefault();
        if (!drag.moved && distance < 5) {
            return;
        }
        drag.moved = true;
        drag.x = point.clientX;
        drag.y = point.clientY;
        positionImageDrop(drag);
    }, { passive: false });

    editor.addEventListener("touchend", function (event) {
        if (imageDrag && imageDrag.ghost) {
            event.preventDefault();
        }
        finishImageDrag(true);
    }, { passive: false });
    editor.addEventListener("touchcancel", function () { finishImageDrag(false); });
    window.addEventListener("pagehide", function () { finishImageDrag(false); });
    ["contextmenu", "dragstart"].forEach(function (name) {
        editor.addEventListener(name, function (event) {
            if (draggableImage(event.target)) {
                event.preventDefault();
            }
        });
    });
`;
