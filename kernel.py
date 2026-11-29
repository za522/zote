"""Local bridge for explicitly run cells. Each notebook gets a Jupyter kernel."""
import json
import queue
import sys
import time
import traceback

from jupyter_client import KernelManager

kernels = {}


def stop(notebook):
    pair = kernels.pop(notebook, None)
    if pair:
        manager, client = pair
        client.stop_channels()
        manager.shutdown_kernel(now=True)


def run(notebook, source):
    if notebook not in kernels:
        manager = KernelManager(kernel_name="python3")
        manager.start_kernel()
        client = manager.client()
        client.start_channels()
        kernels[notebook] = (manager, client)
        client.wait_for_ready(timeout=15)
        client.execute("%matplotlib inline", silent=True, store_history=False)
    _, client = kernels[notebook]
    request = client.execute(source, allow_stdin=False)
    deadline = time.monotonic() + 30
    text, images = [], []
    while True:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError("Cell exceeded 30 seconds. The notebook kernel was reset.")
        try:
            event = client.get_iopub_msg(timeout=remaining)
        except queue.Empty:
            raise TimeoutError("Cell exceeded 30 seconds. The notebook kernel was reset.") from None
        if event["parent_header"].get("msg_id") != request:
            continue
        kind, content = event["msg_type"], event["content"]
        if kind == "status" and content["execution_state"] == "idle":
            break
        if kind == "stream":
            text.append(content["text"])
        elif kind == "error":
            text.append(content["ename"] + ": " + content["evalue"] + "\n")
        elif kind == "clear_output":
            text.clear()
            images.clear()
        elif kind in ("execute_result", "display_data"):
            data = content["data"]
            if "image/png" in data:
                if len(images) < 6 and len(data["image/png"]) < 1_000_000:
                    images.append(data["image/png"])
                else:
                    text.append("[Figure exceeded output limit]\n")
            elif "text/plain" in data:
                text.append(data["text/plain"] + "\n")
    combined = "".join(text)
    return {"text": combined[:50_000] + ("\n[Output truncated]" if len(combined) > 50_000 else ""), "images": images}


try:
    for line in sys.stdin:
        notebook = None
        try:
            payload = json.loads(line)
            notebook = payload["notebook"]
            result = run(notebook, payload["source"])
        except Exception as error:
            if notebook:
                try:
                    stop(notebook)
                except Exception:
                    traceback.print_exc(file=sys.stderr)
            result = {"text": str(error), "images": []}
        print(json.dumps(result), flush=True)
finally:
    for notebook in list(kernels):
        stop(notebook)
