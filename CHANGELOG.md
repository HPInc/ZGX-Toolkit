# Version 1.3813 → v1.38.28 (December 2026)

## What's New

### Bug Fixes
Validate fields for device card on updates instead of just on Setup

Encode public key in base64 before sending over SSH terminal for device Setup

Add "Skip mDNS" and "Back" buttons for device Setup.

Add event listener for Settings opt-out for Telemetry and Logging levels so extension doesn't need to be restarted to pick up changes

Explicitly use the username for SSH connections instead of using the `User` value in ssh_config. This fixes a bug where the old username was being used even after a device card was updated after Setup. This also enables another user to be created for a device with a separate device card.

Quick Links in the sidebar are included in keyboard navigation with TAB

Recreate `id_ed25519.pub` if missing.

# Version v1.38.8 → v1.38.12 (November 2026)

## What's New

### Bug Fixes
Enable filtering of runtimes for Ciphers, KexAlgorithms, and HostKeyAlgorithms for ssh2. Also add in support for the algorithm configuration modifiers ^, +, -. This allows the macOS to successfully connect with its default SSH configuration.

# Version v1.38.4 → v1.38.8 (October 2026)

## What's New

### Bug Fixes
Fix for crash on some machines with sshcrypto.node

# Version v1.35.10 → v1.38.4 (October 2026)

## What's New

## Major Features

### Remote Status Indicator
The visual appearance of the windows has been updated to make it easier to identify which window represents an SSH connection to a device. A window that represents an active SSH connection will display only that device in its device list, and the Connect button will change to Disconnect. Windows that do not represent an active SSH connection will continue to display all devices. Devices that already have an active SSH connection will appear with a green border around their device card in the Devices List, and the Connect button for those devices will also be changed to Disconnect. You will not be able to modify the details of a device while it is connected.

To help identify which devices are reachable, you can perform an SSH ping using the Refresh Status button. This button appears under the Connect dropdown for an individual device or on the Manage Devices page to test all devices at once. The border around a device will change from white to blue when an SSH ping is successful. If the device cannot be reached, the border will turn orange to indicate a connectivity issue. 
Users can configure automatic device reachability checks inside Visual Studio Code Settings -> Z Toolkit -> Reachability. 

### Per Device sudo password handling for pair/unpair workflows
Separate passwords for devices can now be used for ConnectX Device Pairing

### Allow Z Runtime (ZRT) to install on x86 machines
Z Runtime can now be installed on x86/64 Ubuntu machines. Windows is not supported.

### Bug Fixes
- SSH Host Verification with ssh_config files.

# Version v1.21.8 → v1.35.10 (September 2026)

## What's New

This release expands HP ZGX Toolkit beyond ZGX Nano to support the full range of HP Z AI workstations with NVIDIA hardware—including the newly launched HP ZGX Fury and HP Z-series x86 devices (Z2, Z4, Z6, Z8). To deliver a tailored experience across this wider hardware lineup, the extension now automatically identifies the type of device you're connecting to during setup. (If the detected type doesn't look right, you can confirm or correct it before setup completes.)

Device awareness unlocks two meaningful improvements in this release: smarter pairing eligibility and a new application in the catalog.

## Major Features

### ConnectX Pairing Now Supported on ZGX Fury
ConnectX device pairing, introduced in the March 2026 release, now extends to HP ZGX Fury devices. You can pair two ZGX Nanos or two ZGX Furys for high-bandwidth local networking—each pair must consist of two devices of the same type connected with a QSFP high speed networking cable.

### HP Z Runtime
HP Z Runtime (ZRT) is HP's new vLLM wrapper software for pulling, serving, and managing large language models locally, with capabilities that streamline production model serving on ZGX devices. Install it directly from Z Toolkit or through the Canonical Snapcraft store (https://snapcraft.io/zrt).

#### What ZRT offers:
 - Pull and run models from popular model hubs with a single command
 - Serve models through an OpenAI-compatible API for use with your existing tools
 - Streamlined model lifecycle management designed for local inference
 - Passes vLLM tags to properly serve models locally

ZRT is available for HP ZGX Fury and HP ZGX Nano devices. To install, open the Device Manager, select your ZGX device, click Manage Apps, and choose HP Z Runtime under Model Serving.

### Other Changes
- Small bug fixes and improvements.

### Upgrade Notes
 
**Minimum VS Code version:** This release requires VS Code **1.102.3 or later**. If you're on an older version, please update VS Code before upgrading the extension.

# Version v1.21.5 → v1.21.8 (June 2026)

## What's New

### Bug Fixes
- **SSH Connectivity** - Fixes SSH "Test Connection" failures during device setup by improving reliability of connections across different terminal configurations.
- **Manual Setup** - Updates manual commands for SSH key generation from `rsa` to `ed25519` for improved security and better cross-platform support.

# Version v1.21.3 → v1.21.5 (May 2026)

## What's New

### Telemetry Enabled by Default
Telemetry is now enabled by default to help improve the extension. If you had previously disabled telemetry, your preference is preserved and will not be overridden. To change this at any time, update the [Telemetry Enabled](vscode://settings/zgxToolkit.telemetry.enabled) setting in VS Code Settings (`File > Preferences > Settings`, then search for "ZGX Toolkit").

# Version v1.13.6 → v1.21.3 (March 2026)

## What's New
This release introduces **ConnectX device pairing**, enabling two ZGX Nano devices to be linked together for high-performance networking over ConnectX NICs - all managed directly from VS Code. It also delivers UX polish, a more capable RAG sample, and a collection of bug fixes.

## Major Features

### ConnectX Device Pairing
You can now pair two ZGX Nano devices to form a high-bandwidth ConnectX network link. The entire pairing workflow—selecting devices, entering credentials, configuring NICs, and monitoring the result—is handled within the extension.

#### What's included:
- **ConnectX NIC Configuration** - SSH-based configuration and unconfiguration of ConnectX NICs is wired into the group service, with centralized SSH connection utilities shared across the application.
- **Pair Devices View** - A dedicated view and controller guide the user through selecting two devices, entering the sudo password, and completing ConnectX pairing. Error paths include overlay messaging and group/NIC rollback on failure.
- **Pairing Details View** - Shows the ConnectX network interfaces and their assigned IP addresses for each device in the pair. Accessible via the Sidebar, Device Manager, and the "Show Pairing Details" command palette entry.
- **Unpair Devices View** - A dedicated view to list the devices in a pair, collect the sudo password, unconfigure the ConnectX NICs, and remove the group.
- **Sidebar Pairing Integration** - The sidebar device list now separates devices into "Paired" and "Unpaired" collapsible sections. Paired devices are grouped in expandable pair containers that include Pair Details and Unpair action buttons.
- **Device Manager Pairing Integration** - Pair containers with Pairing Details and Unpair Devices buttons are surfaced in the Device Manager.
- **Deleting a Paired Device** - Attempting to delete a paired device shows a warning overlay, prompts for the sudo password, and proceeds with unpairing before deletion. Unpairing will succeed even if one (or both) of the devices are not reachable on the network.

#### Getting started:
1. Open the Device Manager
2. Click **Pair Devices** button to open the Pair Devices View
3. Select two set up ZGX devices and click **Pair Devices**
4. Enter the sudo password when prompted; the extension will configure ConnectX and report the result
5. Use the **Pair Details** button to inspect ConnectX IP addresses, or **Unpair** to remove the link

### RAG Sample: Sample Questions
The RAG quick-start sample now ships with pre-defined sample questions. This makes it faster to explore the application's capabilities and understand RAG workflows on your ZGX device without having to craft your own queries first.

### Other Changes
- Small bug fixes and improvements.

---

# Version v1.13.3 → v1.13.6 January 2026

## What's New
This release contains bug fixes and improvements.

# Version v1.8.0 → v1.13.3 January 2026

## What's New
This release brings significant improvements to device management and network reliability, along with a new sample project and extensive test coverage enhancements.

## Major Features

### Automatic Device IP Discovery with mDNS
Your ZGX device's IP address may change due to DHCP lease renewals or network reconfiguration. With this release, the ZGX Toolkit can now automatically track and update device IP addresses in the background, so you never lose connectivity.

#### Benefits for you:
- No more manually updating IP addresses when your device moves or your network changes
- Seamless reconnection to devices, even after network disruptions
- Device Manager now shows a "Rediscover Device" button for quick manual updates

#### How it works:
- When you first set up a device with SSH key authentication, the extension registers a unique identifier on your ZGX device using the Avahi mDNS service
- A background updater periodically rediscovers registered devices and updates their IP addresses if they've changed
- If you have existing devices that were set up before this update, you'll see a notification prompting you to complete the mDNS registration

### RAG Sample Application for AI Workflows
A new ready-to-run Retrieval-Augmented Generation (RAG) sample has been added to help you get started with AI development on your ZGX device.
 
#### Benefits for you:
- Jump-start your AI projects with a working example instead of building from scratch
- Learn RAG implementation patterns 
- Develop and test entirely on local hardware with no cloud API costs or data egress fees

#### What's included:
- A complete Python application using Streamlit, Ollama, and LangChain
- In-memory FAISS vector store for document embedding and retrieval
- PDF document ingestion with automatic chunking
- Interactive Q&A interface powered by your local LLM

#### Getting started:
1. Install the required applications on your ZGX device (Ollama, Python/Miniforge)
2. Select the Quick Start Templates option on the bottom of the extension
3. Select the "Build your first RAG application" card
4. Follow the instructions on the next screen

This sample demonstrates best practices for building retrieval-augmented AI applications entirely on your local hardware—no cloud services required.

## Quality & Reliability Improvements
- **Expanded test coverage:** Comprehensive new test suites for device services, DNS registration, discovery services, and view controllers
- **Code organization:** Added copyright headers across test files and utility scripts
- **Connection service improvements:** Better handling of DNS service registration with detailed error types and recovery paths
- **Discovery service enhancements:** Improved handling of multiple network interfaces and protocol support (TCP/UDP)
- **Background updater resilience:** Graceful error handling when discovery fails, with automatic retry on next interval

## Upgrade Notes
**Existing devices:** After upgrading, devices set up with SSH key authentication will prompt for mDNS registration. This is optional but recommended for automatic IP tracking.

**No breaking changes:** All existing functionality remains unchanged. The new features are additive and backward-compatible.

# v0.0.47 → v1.7.3 (October 2025 - November 2025)

## Feature Highlights

### Built-in ZGX Network Discovery

Discover HP ZGX devices on your local network automatically using mDNS. No more manually tracking IP addresses or hunting through your network, just run the discovery command from the Device Manager and connect to detected ZGX devices by name. This streamlines first-time setup and makes it easy to reconnect when network configurations change.

### One-Click Application Installation

Install a curated AI development stack on your ZGX device directly from VS Code. Select from Python environments (Miniforge, pip, uv, poetry), container tools (Podman), AI productivity tools (Ollama, MLflow, Streamlit, Open WebUI), and developer utilities (curl, nvtop, nmon). Dependencies are resolved automatically with real-time progress visualization. Get from fresh device to production-ready AI workstation in minutes.

### SSH-Only Authentication (Security First)

Password authentication has been completely removed in favor of SSH key-based authentication. The extension now guides you through generating SSH keys, adding them to your ZGX device, and maintaining secure connections, all from within VS Code. This enterprise-ready approach reduces security risks while simplifying the setup experience.

### Configurable Logging & Telemetry

New granular controls for debugging and diagnostics. Adjust log levels (Error, Warn, Info, Debug, Trace) from the command palette, open or locate log files with one click, and enable/disable extension telemetry independently of VS Code's global settings. Logs now write to both the VS Code output channel and rotating daily files, making field issue troubleshooting significantly easier.

### Open-Source release

The extension source code is now fully available at https://github.com/HPInc/ZGX-Toolkit.

## Developer Experience

### Quick Links Sidebar

Access frequently used resources and documentation instantly with the new Quick Links menu. Jump to the ZGX onboarding guide, GitHub repository, or key documentation without 
leaving your editor.

### Centralized Quick-Start Guides 

Accessible from the quick links sidebar, you can now browse and select quick-start guides through a visual card-based interface. Better organization and clearer visual hierarchy make it easier to find the right starting point for your AI projects.
### Improved Application Selection UI

- Sticky footer navigation: Install, Continue, and action buttons stay visible as you scroll through the app catalog
- Pinned buttons in editor: Quick access to common actions from any view
- Enhanced completion screen: Clearer success states with next-step guidance after installations complete
- Uninstallation support: It is now possible to selectively uninstall applications from the application management screen.
Smarter SSH Workflows
- Non-standard port support: SSH commands now correctly handle custom ports with proper -p flags
- Auto-generated config entries: The extension safely manages your ~/.ssh/config file, creating and maintaining host entries for ZGX devices without overwriting your existing configurations
- Clearer error messages: When Remote-SSH isn't available, you get explicit commands you can copy and run manually

### Accessibility Improvements

Fixed color contrast issues in high-contrast themes (both light and dark variants). Code boxes, text elements, and UI components now meet accessibility standards for users requiring enhanced visual contrast.

### Enhanced Inference & Fine-Tuning Pages

Connect buttons on Inference and Fine-Tuning pages now work reliably. These critical workflows are no longer blocked by connectivity issues.
