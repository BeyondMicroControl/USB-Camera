/*
 * CameraVoiceControl.js | voice commands for the USB Camera pages
 *
 * Classic script. Load res/VoiceCommands.js first, then this file, then call
 * oCameraVoiceControl.init() once the page markup exists.
 *
 * The page is driven only through its existing buttons and the camera <select>,
 * so the same container works with index.html and index2.html, and does not depend
 * on their (module-scoped) internals. Listening starts from the toggle button,
 * because browsers require a user gesture before the microphone can be opened.
 *
 * The recogniser knows 18 English words only, so each word is mapped per view.
 */
function CameraVoiceControl()
{
    this.configuration = {
        "toggleId": "voiceToggle",
        "statusId": "voiceStatus",
        "videoId": "cam",
        "cameraSelectId": "camera",
        "stitchToolsId": "stitchTools",
        "threshold": 0.85,
        "commands": {
            "capture": {
                "go":    { "action": "press",  "target": "snap",      "label": "Snapshot", "requiresCamera": true },
                "three": { "action": "timer",  "target": "snap",      "label": "Snapshot in 3 s", "seconds": 3 },
                "five":  { "action": "timer",  "target": "snap",      "label": "Snapshot in 5 s", "seconds": 5 },
                "no":    { "action": "cancel", "label": "Cancel countdown" },
                "one":   { "action": "press",  "target": "add",       "label": "Add frame", "requiresCamera": true },
                "yes":   { "action": "press",  "target": "start",     "label": "Start camera" },
                "stop":  { "action": "press",  "target": "stop",      "label": "Stop camera" },
                "up":    { "action": "camera", "step": 1,             "label": "Next camera" },
                "down":  { "action": "camera", "step": -1,            "label": "Previous camera" },
                "right": { "action": "press",  "target": "stitchTab", "label": "Stitch view" }
            },
            "stitch": {
                "up":    { "action": "press",  "target": "plusZoom",  "label": "Zoom in" },
                "down":  { "action": "press",  "target": "minus",     "label": "Zoom out" },
                "zero":  { "action": "press",  "target": "fit",       "label": "Fit to view" },
                "yes":   { "action": "press",  "target": "save",      "label": "Save PNG" },
                "left":  { "action": "press",  "target": "captureTab", "label": "Camera view" }
            }
        }
    };

    var oCameraVoiceControl = this;
    var oVoiceCommands = null;
    var toggleButton = null;
    var statusElement = null;
    var countdownId = null;
    var countdownLeft = 0;
    var isStarting = false;

    function byId(id) { return document.getElementById(id); }

    // The stitch toolbar only exists on index2.html; index.html always counts as "capture".
    function currentMode()
    {
        var tools = byId(oCameraVoiceControl.configuration.stitchToolsId);
        return (tools && !tools.hidden) ? "stitch" : "capture";
    }

    // videoWidth stays 0 until the stream delivers its first frame.
    function isCameraReady()
    {
        var video = byId(oCameraVoiceControl.configuration.videoId);
        return Boolean(video && video.videoWidth > 0);
    }

    function report(text, isWarning)
    {
        if (!statusElement)
        {
            return;
        }
        statusElement.textContent = text;
        statusElement.hidden = !text;
        statusElement.classList.toggle("warn", Boolean(isWarning));
    }

    function updateToggle()
    {
        var isOn = oCameraVoiceControl.isListening();
        toggleButton.setAttribute("aria-pressed", String(isOn));
        toggleButton.disabled = isStarting;
        toggleButton.textContent = isStarting ? "Loading voice…" : (isOn ? "🎤 Voice on" : "🎤 Voice off");
    }

    // A hidden or disabled button means the page does not offer that action right now.
    function press(id)
    {
        var button = byId(id);
        if (!button || button.disabled || button.hidden)
        {
            return false;
        }
        button.click();
        return true;
    }

    function switchCamera(step)
    {
        var select = byId(oCameraVoiceControl.configuration.cameraSelectId);
        if (!select || select.hidden || select.options.length < 2)
        {
            return false;
        }
        var count = select.options.length;
        select.selectedIndex = (select.selectedIndex + step + count) % count;
        select.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
    }

    function cancelCountdown()
    {
        var wasActive = countdownId !== null;
        if (wasActive)
        {
            clearInterval(countdownId);
            countdownId = null;
        }
        return wasActive;
    }

    // A spoken self-timer lets the speaker step back into the frame before the capture.
    function startCountdown(command)
    {
        cancelCountdown();
        countdownLeft = command.seconds;
        report("Snapshot in " + countdownLeft + " s. Say \"no\" to cancel.");
        countdownId = setInterval(function()
        {
            countdownLeft--;
            if (countdownLeft > 0)
            {
                report("Snapshot in " + countdownLeft + " s. Say \"no\" to cancel.");
                return;
            }
            cancelCountdown();
            if (isCameraReady() && press(command.target))
            {
                report("Snapshot taken.");
            }
            else
            {
                report("Camera not ready, no snapshot taken.", true);
            }
        }, 1000);
        return true;
    }

    function execute(command)
    {
        switch (command.action)
        {
            case "press":
                return (!command.requiresCamera || isCameraReady()) && press(command.target);
            case "timer":
                return isCameraReady() && startCountdown(command);
            case "cancel":
                return cancelCountdown();
            case "camera":
                return switchCamera(command.step);
            default:
                return false;
        }
    }

    // Only the page's presence of the control matters here, not its momentary enabled state.
    function isOffered(command)
    {
        if (command.action === "cancel")
        {
            return true;
        }
        var id = command.action === "camera" ? oCameraVoiceControl.configuration.cameraSelectId : command.target;
        return Boolean(byId(id));
    }

    this.describe = function(mode)
    {
        var commands = oCameraVoiceControl.configuration.commands[mode || currentMode()];
        return Object.keys(commands).filter(function(word)
        {
            return isOffered(commands[word]);
        }).map(function(word)
        {
            return word + ": " + commands[word].label;
        }).join(" · ");
    };

    this.handleCommand = function(word)
    {
        var modeBefore = currentMode();
        var command = oCameraVoiceControl.configuration.commands[modeBefore][word];
        if (!command)
        {
            report("Heard \"" + word + "\", which has no command in this view.", true);
            return;
        }
        if (!execute(command))
        {
            report("\"" + word + "\" (" + command.label + ") is not available right now.", true);
            return;
        }

        // View-changing commands update the DOM synchronously, so list the new view's words.
        var modeAfter = currentMode();
        report(modeAfter !== modeBefore ? command.label + ". " + oCameraVoiceControl.describe(modeAfter)
                                        : "\"" + word + "\": " + command.label);
    };

    this.isListening = function() { return Boolean(oVoiceCommands && oVoiceCommands.isListening()); };

    this.start = async function()
    {
        if (isStarting || oCameraVoiceControl.isListening())
        {
            return;
        }
        isStarting = true;
        updateToggle();
        report("Loading voice model…");
        try
        {
            if (!oVoiceCommands)
            {
                oVoiceCommands = new VoiceCommands({
                    threshold: oCameraVoiceControl.configuration.threshold,
                    emitWindowEvent: false,
                    onCommand: function(word) { oCameraVoiceControl.handleCommand(word); },
                    onError: function(error)
                    {
                        cancelCountdown();
                        report(error.message, true);
                        updateToggle();
                    }
                });
            }

            // No await before this call: the microphone request must stay inside the click gesture.
            var isReady = await oVoiceCommands.start();
            if (isReady === true)
            {
                report("Listening. " + oCameraVoiceControl.describe());
            }
        }
        catch (error)
        {
            report(error.message, true);
        }
        finally
        {
            isStarting = false;
            updateToggle();
        }
    };

    this.stop = function()
    {
        cancelCountdown();
        if (oVoiceCommands)
        {
            oVoiceCommands.stop();
        }
        report("");
        updateToggle();
    };

    this.toggle = function()
    {
        if (oCameraVoiceControl.isListening())
        {
            oCameraVoiceControl.stop();
        }
        else
        {
            oCameraVoiceControl.start();
        }
    };

    this.init = function()
    {
        toggleButton = byId(oCameraVoiceControl.configuration.toggleId);
        statusElement = byId(oCameraVoiceControl.configuration.statusId);
        if (!toggleButton)
        {
            return false;
        }
        toggleButton.onclick = oCameraVoiceControl.toggle;
        window.addEventListener("pagehide", oCameraVoiceControl.stop);
        report("");
        updateToggle();
        return true;
    };
}

var oCameraVoiceControl = new CameraVoiceControl();