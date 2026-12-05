"""Aethi Local: general text assistant and launch drafts using local Ollama."""

import http.client
import json
import queue
import threading
import tkinter as tk
from pathlib import Path
from tkinter import filedialog, messagebox, ttk

SCHEMA = {
    "type": "object",
    "properties": {
        "name": {"type": "string"},
        "hook": {"type": "string"},
        "copy": {"type": "string"},
        "captions": {"type": "array", "items": {
            "type": "object", "properties": {
                "start": {"type": "number"}, "end": {"type": "number"},
                "text": {"type": "string"},
            }, "required": ["start", "end", "text"],
        }},
    },
    "required": ["name", "hook", "copy", "captions"],
}


def request(path, payload=None):
    connection = http.client.HTTPConnection("127.0.0.1", 11434, timeout=180 if payload else 4)
    try:
        data = None if payload is None else json.dumps(payload).encode("utf-8")
        connection.request("POST" if payload else "GET", path, body=data,
                           headers={"Content-Type": "application/json"})
        response = connection.getresponse()
        raw = response.read(1_000_001)
        if len(raw) > 1_000_000:
            raise ValueError("The local model returned too much data.")
        result = json.loads(raw)
        if response.status != 200:
            raise ValueError(result.get("error", "Ollama could not complete the request."))
        return result
    except (OSError, http.client.HTTPException) as error:
        raise ValueError("Cannot reach Ollama at 127.0.0.1:11434. Start Ollama and refresh the model list.") from error
    finally:
        connection.close()


def installed_models():
    return sorted({item["name"] for item in request("/api/tags").get("models", [])
                   if isinstance(item.get("name"), str) and not (
                       item["name"].lower().endswith("-cloud") or item["name"].lower().endswith(":cloud")
                       or item.get("remote_model") or item.get("remote_host")
                   )})


def clean_draft(value, duration=None):
    if not isinstance(value, dict):
        raise ValueError("Aethi expected a JSON object.")
    clean = {"format": "aethexflow.launch-draft", "version": 1}
    for key, size in (("name", 80), ("hook", 65), ("copy", 3000)):
        text = value.get(key)
        if not isinstance(text, str):
            raise ValueError("The draft needs a name, hook, and posting copy.")
        clean[key] = text.strip()[:size]
    captions = value.get("captions")
    if not isinstance(captions, list):
        raise ValueError("Captions must be a list.")
    previous_end = 0
    clean["captions"] = []
    for caption in sorted(captions, key=lambda item: float(item["start"])):
        start = round(float(caption["start"]), 3)
        end = round(float(caption["end"]), 3)
        text = caption["text"].strip()
        if not text or len(text) > 220 or not 0 <= previous_end <= start < end < float("inf"):
            raise ValueError("Use readable, non-overlapping captions with valid start and end times.")
        if duration is not None and end > duration:
            raise ValueError("A caption extends beyond the clip duration. Try again or fix its time.")
        clean["captions"].append({"start": start, "end": end, "text": text})
        previous_end = end
    return clean


def generate(model, brief, duration, language):
    result = request("/api/chat", {
        "model": model, "stream": False, "format": SCHEMA,
        "options": {"temperature": 0.3, "num_predict": 1200},
        "messages": [{
            "role": "system",
            "content": (
                "Draft an honest short-video launch kit from the provided brief. "
                "Use the requested language. Return JSON with name, hook, copy, and captions. "
                "The hook must fit 65 characters. Caption times are seconds relative to the cut, "
                "ascending, non-overlapping and within the given duration. Keep caption text short. "
                "Draft on-screen copy instead of claiming you transcribed footage. "
                "Do not invent claims missing from the brief."
            ),
        }, {
            "role": "user",
            "content": f"Language: {language}\nClip duration in seconds: {duration}\nBrief or transcript:\n{brief}",
        }],
    })
    return clean_draft(json.loads(result["message"]["content"]), duration)


def generate_text(model, history, brief, language):
    context = []
    characters = len(brief)
    for index in range(len(history) - 2, -1, -2):
        exchange = history[index:index + 2]
        exchange_size = sum(len(item["content"]) for item in exchange)
        if characters + exchange_size > 24000:
            break
        context[0:0] = exchange
        characters += exchange_size
    result = request("/api/chat", {
        "model": model, "stream": False,
        "options": {"temperature": 0.4, "num_predict": 1200},
        "messages": [{
            "role": "system",
            "content": (
                "You are Aethi, a general multilingual assistant running on the user's computer. "
                f"Reply in {language}. Use the conversation history when it is relevant. "
                "Be accurate and practical. No browsing or external tools are available; "
                "do not invent sources or claim an action was executed."
            ),
        }, *context, {"role": "user", "content": brief}],
    })
    answer = result["message"]["content"]
    if not isinstance(answer, str) or not answer.strip():
        raise ValueError("The local model returned no text.")
    return answer


class Aethi(ttk.Frame):
    def __init__(self, root):
        super().__init__(root, padding=18)
        root.title("Aethi Local · AethexFlow")
        root.geometry("820x680")
        root.minsize(550, 460)
        self.pack(fill="both", expand=True)
        self.columnconfigure(0, weight=1)
        self.rowconfigure(5, weight=1)
        self.events = queue.Queue()
        self.result_kind = None
        self.chat = []
        self.status = tk.StringVar(value="Checking for local models…")
        ttk.Label(self, text="Aethi Local", font=("TkDefaultFont", 21, "bold")).grid(sticky="w")
        ttk.Label(self, text="Chat with a local AI model or draft a launch kit. Your chat stays in this app session.").grid(sticky="w", pady=(0, 10))
        options = ttk.Frame(self)
        options.grid(sticky="ew", pady=(0, 8))
        self.model = ttk.Combobox(options, state="readonly", width=22)
        self.model.pack(side="left", padx=(0, 5))
        self.refresh = ttk.Button(options, text="Refresh models", command=self.models)
        self.refresh.pack(side="left", padx=(0, 13))
        self.mode = ttk.Combobox(options, state="readonly", width=14,
                                 values=["AI assistant", "Launch draft"])
        self.mode.set("AI assistant")
        self.mode.pack(side="left", padx=(0, 8))
        ttk.Label(options, text="Clip sec.").pack(side="left")
        self.duration = ttk.Entry(options, width=6)
        self.duration.insert(0, "9")
        self.duration.pack(side="left", padx=(4, 12))
        ttk.Label(options, text="Language").pack(side="left")
        self.language = ttk.Entry(options, width=12)
        self.language.insert(0, "English")
        self.language.pack(side="left", padx=4)
        ttk.Label(self, text="Message, brief or transcript").grid(sticky="w")
        self.brief = tk.Text(self, height=5, wrap="word", undo=True, padx=6, pady=5)
        self.brief.grid(sticky="ew", pady=(3, 9))
        self.brief.bind("<Control-Return>", self.send_shortcut)
        self.output = tk.Text(self, wrap="word", undo=True, padx=6, pady=5)
        self.output.grid(sticky="nsew")
        actions = ttk.Frame(self)
        actions.grid(sticky="ew", pady=(9, 5))
        self.draft = ttk.Button(actions, text="Send", command=self.run_draft)
        self.draft.pack(side="left")
        self.clear = ttk.Button(actions, text="Clear chat", command=self.clear_chat)
        self.clear.pack(side="left", padx=(7, 0))
        self.save = ttk.Button(actions, text="Save result", command=self.save_draft)
        self.save.pack(side="left", padx=7)
        ttk.Label(self, textvariable=self.status, wraplength=540).grid(sticky="w")
        root.after(90, self.consume)
        self.models()

    def background(self, operation, task):
        self.draft.state(["disabled"])
        self.refresh.state(["disabled"])
        self.clear.state(["disabled"])
        self.save.state(["disabled"])

        def run():
            try:
                self.events.put((operation, task(), None))
            except (ValueError, OSError, KeyError, TypeError, AttributeError) as error:
                self.events.put((operation, None, str(error)))

        threading.Thread(target=run, daemon=True).start()

    def models(self):
        self.status.set("Checking for local models…")
        self.background("models", installed_models)

    def run_draft(self):
        brief = self.brief.get("1.0", "end-1c").strip()
        model = self.model.get()
        if not brief or not model:
            messagebox.showwarning("Aethi Local", "Choose a local model and enter a request.")
            return
        if len(brief) > 24000:
            messagebox.showwarning("Aethi Local", "Use at most 24,000 characters.")
            return
        language = self.language.get().strip() or "English"
        if self.mode.get() == "AI assistant":
            self.status.set("Aethi is replying with your local model…")
            history = list(self.chat)
            self.background("text", lambda: {
                "prompt": brief,
                "answer": generate_text(model, history, brief, language),
            })
            return
        try:
            duration = float(self.duration.get())
            if not 0.1 <= duration < float("inf"):
                raise ValueError
        except ValueError:
            messagebox.showwarning("Aethi Local", "Enter the clip length in seconds.")
            return
        brief = self.brief.get("1.0", "end-1c").strip()
        model = self.model.get()
        if not brief or not model:
            messagebox.showwarning("Aethi Local", "Choose a local model and add a brief or transcript.")
            return
        language = self.language.get().strip() or "English"
        self.status.set("Drafting on your machine…")
        self.background("draft", lambda: generate(model, brief, duration, language))

    def consume(self):
        try:
            operation, result, error = self.events.get_nowait()
        except queue.Empty:
            self.after(90, self.consume)
            return
        if error:
            self.status.set(error)
        elif operation == "models":
            current = self.model.get()
            self.model["values"] = result
            self.model.set(current if current in result else result[0] if result else "")
            self.status.set("Local model ready." if result else "No local model is installed in Ollama.")
        elif operation == "text":
            self.chat.extend([
                {"role": "user", "content": result["prompt"]},
                {"role": "assistant", "content": result["answer"]},
            ])
            self.result_kind = "text"
            transcript = "\n\n".join(
                ("You" if item["role"] == "user" else "Aethi") + ":\n" + item["content"]
                for item in self.chat
            )
            self.output.delete("1.0", "end")
            self.output.insert("1.0", transcript)
            self.output.see("end")
            self.brief.delete("1.0", "end")
            self.status.set("Local reply ready. Continue the conversation or save the transcript.")
        else:
            self.result_kind = "draft"
            self.output.delete("1.0", "end")
            self.output.insert("1.0", json.dumps(result, ensure_ascii=False, indent=2))
            self.status.set("Draft ready. Edit the JSON or save it for Clip Launch Kit.")
        self.draft.state(["!disabled"] if self.model.get() else ["disabled"])
        self.refresh.state(["!disabled"])
        self.clear.state(["!disabled"])
        self.save.state(["!disabled"])
        self.after(90, self.consume)

    def send_shortcut(self, _event):
        self.run_draft()
        return "break"

    def clear_chat(self):
        self.chat.clear()
        self.result_kind = None
        self.output.delete("1.0", "end")
        self.brief.delete("1.0", "end")
        self.status.set("Chat cleared. Your local model is ready for a new conversation.")
        self.brief.focus_set()

    def save_draft(self):
        if self.result_kind is None:
            messagebox.showwarning("Aethi Local", "Generate a result first.")
            return
        if self.result_kind == "text":
            try:
                filename = filedialog.asksaveasfilename(
                    defaultextension=".txt", initialfile="aethi-chat.txt",
                    filetypes=[("Text file", "*.txt")])
                if filename:
                    Path(filename).write_text(self.output.get("1.0", "end-1c") + "\n", encoding="utf-8")
                    self.status.set("Chat transcript saved.")
            except OSError as error:
                messagebox.showwarning("Could not save response", str(error))
            return
        try:
            draft = clean_draft(json.loads(self.output.get("1.0", "end-1c")))
            filename = filedialog.asksaveasfilename(
                defaultextension=".json", initialfile="aethi-launch-draft.json",
                filetypes=[("Aethi launch draft", "*.json")],
            )
            if filename:
                Path(filename).write_text(json.dumps(draft, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
                self.status.set("Saved. Open Clip Launch Kit and choose Import Aethi draft.")
        except (ValueError, KeyError, TypeError, OSError, AttributeError) as error:
            messagebox.showwarning("Could not save draft", str(error))


if __name__ == "__main__":
    window = tk.Tk()
    Aethi(window)
    window.mainloop()
