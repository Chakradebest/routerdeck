/** Plain data, so a test can check that every page has a help topic. */
export interface Topic { id: string; title: string; intro: string; can: [string, string][]; tip?: string }
export interface Guide { id: string; title: string; when: string; steps: string[]; page: string; pageLabel: string }

export const TOPICS: Topic[] = [
  { id: 'overview', title: 'Overview', intro: 'Your starting point. One look tells you whether the network is healthy.', can: [
    ['The headline', 'Says in plain words whether you are online and whether anything needs attention.'],
    ['Internet delay', 'How long a message takes to reach the internet and return. Below 50 ms feels instant.'],
    ['Wi-Fi signal', 'How well this PC hears the Wi-Fi. Above 60% is comfortable.'],
    ['Security', 'The most important findings. See all opens the full list.']], tip: 'Red marks under the chart are lost replies. One now and then is normal. Many in a row are not.' },
  { id: 'map', title: 'Network map', intro: 'A picture of your main router and the devices behind it.', can: [
    ['Solid box', 'Seen in the last ten minutes.'], ['Dashed box', 'Known, but not seen recently. It may be asleep or switched off.']], tip: 'Boxes show names once you name devices on the Devices page.' },
  { id: 'devices', title: 'Devices', intro: 'Everything found on your home network.', can: [
    ['Scan network', 'Asks every address on your network for a sign of life. Takes about 15 seconds.'],
    ['Name', 'Click a name, type your own, and click elsewhere to save.'],
    ['Protect', 'Tells RouterDeck never to open that device\'s management page. Your main router is protected already.'],
    ['Private address', 'Phones often use a random hardware address, so one phone can appear twice over time.']], tip: 'After your first scan, new arrivals appear under Notifications. An unknown one is worth checking.' },
  { id: 'wifi', title: 'Wi-Fi', intro: 'Shows the Wi-Fi around you and which channels are crowded.', can: [
    ['Channel load', 'A longer bar means more competing signal from other networks. Shorter is better.'],
    ['The advice line', 'Suggests another channel only when it is clearly better.'],
    ['Radar band', 'Channels shared with weather radar. Routers may have to leave them suddenly.'],
    ['Scan again', 'Refreshes the list. Walk to another room and scan to compare.']], tip: 'Change a channel in the router\'s own settings, or under Router controls if it runs OpenWrt.' },
  { id: 'internet', title: 'Internet', intro: 'Finds out whether a problem is in your home or beyond it.', can: [
    ['Internet delay and Router delay', 'If both are bad, the problem is your Wi-Fi or router. If only Internet is bad, it is probably your provider.'],
    ['Jitter', 'How much the delay jumps around. High jitter makes calls and games stutter.'],
    ['1 hour to 30 days', 'Changes how far back the charts go.'],
    ['DNS', 'DNS turns names like example.com into addresses. Shows its speed and whether it blocks ads.']] },
  { id: 'bandwidth', title: 'Bandwidth', intro: 'How much this PC downloads and uploads.', can: [
    ['The chart', 'Point at it to read exact values.'], ['Show as table', 'Lists the latest values as numbers.']], tip: 'Only this PC is measured. Other devices\' traffic does not pass through it.' },
  { id: 'security', title: 'Security', intro: 'Checks what can be seen from this PC and explains each result.', can: [
    ['Start check', 'Looks for risky services on your devices, such as Telnet or remote control.'],
    ['Critical', 'Fix this soon.'], ['Warning', 'Worth fixing.'], ['Advice', 'Fine for now, could be better.'], ['Good', 'Checked and in order.']], tip: 'Run a network scan first to include the UPnP check.' },
  { id: 'diagnostics', title: 'Diagnostics', intro: 'Tests you run yourself when something does not work.', can: [
    ['Ping', 'Is it reachable, and how fast?'], ['DNS lookup', 'Can its name be found?'], ['Trace route', 'Which stops does the traffic pass, and where does it end? Can take a minute.']],
    tip: 'Try Ping with 1.1.1.1 and then DNS lookup with example.com. If only the second fails, DNS is the problem.' },
  { id: 'connect', title: 'Connect a router', intro: 'Live steps for plugging a spare router into this PC. Each step ticks itself when it is done.', can: [
    ['Step 1', 'Keeps your PC online over Wi-Fi while the cable goes to a router without internet.'],
    ['Find the router', 'Shows the router\'s address, which you enter on the Routers page.'],
    ['Red banner', 'Your PC is sending internet traffic to the spare router. Do step 1 or unplug it.']] },
  { id: 'fleet', title: 'Routers', intro: 'One card per project router, with the firmware advice for your exact version.', can: [
    ['Revision on the label', 'The version printed underneath. It decides which firmware fits.'],
    ['This is a spare router', 'Your confirmation that experimenting on it is safe.'],
    ['Save', 'Stores what you entered.'],
    ['Inspect without login', 'Asks the router who it is. Takes about 5 seconds, needs no password and changes nothing. The answer appears in a box below the button.'],
    ['Forget pairing', 'Use after you reset or reinstall a router that RouterDeck was connected to.'],
    ['Check OpenWrt release', 'Looks up whether a newer OpenWrt version exists.']] },
  { id: 'install', title: 'Install firmware', intro: 'Replaces the firmware of the Netgear R8000, without logging in to it.', can: [
    ['Prepare files', 'Downloads OpenWrt, Netgear\'s own firmware for the way back, and the tool. Every file is checked. Nothing is sent to the router.'],
    ['Checks', 'All must be ticked before the Install button works.'],
    ['Npcap', 'A free network driver the tool needs. You install it once from npcap.com.'],
    ['Install OpenWrt', 'Erases the Netgear settings. Takes about ten minutes.'],
    ['Netgear\'s own firmware', 'Goes back to the original, also when the router no longer starts properly.']], tip: 'Never switch the router off while it is writing.' },
  { id: 'controls', title: 'Router controls', intro: 'Manage a spare router that runs OpenWrt. Nothing here works on original firmware.', can: [
    ['Connect', 'Signs in with the router\'s password, which is never saved. A new OpenWrt has none.'],
    ['Review change', 'Shows exactly what will change. Nothing is sent yet.'],
    ['Apply change', 'Saves a backup, sends the change and starts a 90 second countdown.'],
    ['Keep change', 'Makes it permanent. Test first, then press it.'],
    ['Let it undo', 'Or do nothing. The router restores its old settings when the countdown ends.'],
    ['Firewall review', 'Finds openings to the internet and offers a fix.'],
    ['Set up all Wi-Fi at once', 'One name and password for every free radio. Channels are chosen for you. In Repeater or Extender mode one radio is busy, so it is left out.'],
    ['Wi-Fi security', 'WPA2 only works with nearly everything. WPA2 and WPA3 together lets each device use its best. WPA3 only is strongest, but not every radio can do it. RouterDeck checks that the network is really on air.'],
    ['Create one', 'Makes a password: words, letters and numbers, symbols, or the longest possible.'],
    ['Filtering', 'Switches for ads, trackers, malware, adult sites, gambling, social networks and more. Covers every device on this router.'],
    ['Block my own sites, Always allow', 'Your own exceptions in both directions.'],
    ['Malicious address shield', 'Blocks known attackers and malware servers. Not a virus scanner.'],
    ['Mode', 'Router: its own network. Repeater: joins a Wi-Fi and shares it as its own network. Extender: joins a Wi-Fi and passes the same network on. Access point: extends by cable. Switch: the same without Wi-Fi.'],
    ['Guest Wi-Fi', 'Separate Wi-Fi for visitors, with internet only.'],
    ['WireGuard VPN', 'Paste the file from your VPN provider.']], tip: 'Lost contact after a change? Wait two minutes before doing anything. The router fixes itself.' },
  { id: 'backups', title: 'Backups', intro: 'Copies of router settings, so you can go back.', can: [
    ['Store backup', 'Export the settings file on the router\'s own page, then keep it here.'],
    ['Automatic backups', 'Saved before every change you make under Router controls.'],
    ['Download', 'Gets the file back. Restore it on the router\'s own page.'],
    ['Delete', 'Asks once more, then removes it for good.']], tip: 'Restore only to the same model, version and firmware. Backups contain passwords, so do not share them.' },
  { id: 'notices', title: 'Notifications', intro: 'Things that happened while you were not looking.', can: [
    ['New device', 'Something joined that was not there before.'], ['Internet is not responding', 'Says whether the fault is at home or further away.'], ['Mark all read', 'Clears the number in the menu.']] },
  { id: 'settings', title: 'Settings', intro: 'Appearance, reports and background monitoring.', can: [
    ['Dark or Light', 'Changes the look.'], ['Shareable report', 'A summary with names and addresses removed. Safe to send when asking for help.'], ['Full report', 'Everything, for yourself only.'],
    ['Protected routers', 'Routers that RouterDeck will never open.'], ['Stop monitoring', 'Closing the window does not stop RouterDeck. This does.'], ['Activity log', 'What RouterDeck did and when.']] },
];

export const GUIDES: Guide[] = [
  { id: 'openwrt', title: 'Put OpenWrt on my R8000', when: 'About 30 minutes, no Netgear login needed', page: 'install', pageLabel: 'Open Install firmware', steps: [
    'Connect the router by cable and Inspect it on the Routers page.', 'Open Install firmware and press Prepare files.', 'Install Npcap from npcap.com if that check is not ticked.', 'Type the confirmation, press Install and approve the Windows prompt.', 'Switch the router off, press Enter in the separate window, and switch it on when it says it is waiting.', 'Wait until it says Finished, then 5 more minutes.', 'Press Continue and connect with an empty password.', 'Set a router password under Protection first, then your Wi-Fi.'] },
  { id: 'repeater', title: 'Use the router as a repeater', when: 'Needs a router with OpenWrt', page: 'controls', pageLabel: 'Open Router controls', steps: [
    'Keep the PC on the cable. Open Router controls, then Mode, and choose Repeater.', 'Choose a radio and press Look for networks.', 'Choose your home Wi-Fi and enter its password.', 'Review and apply. Wait until it says it joined and got an address, then keep it.', 'In the Wi-Fi tab, use Set up all Wi-Fi at once.', 'Place the router halfway between your main router and the weak spot.'] },
  { id: 'slow', title: 'My internet feels slow', when: 'Find the cause in two minutes', page: 'internet', pageLabel: 'Open Internet', steps: [
    'Open Internet and compare the two charts.', 'Router delay is bad too: the problem is Wi-Fi. Move closer, then check the channel advice under Wi-Fi.', 'Only Internet delay is bad: the problem is probably your provider. Look at 24 hours to see when it happens.', 'Both look fine: open Bandwidth. This PC may be busy downloading.', 'Download the shareable report under Settings if you want to show it to someone.'] },
  { id: 'intruder', title: 'Who is on my network?', when: 'Recognise every device', page: 'devices', pageLabel: 'Open Devices', steps: [
    'Open Devices and press Scan network.', 'Give each device you recognise a name.', 'For an unknown one, switch your devices off one by one and scan again. The one that goes missing is yours.', 'Still unknown? Change your Wi-Fi password on the main router. Everything must then join again.'] },
  { id: 'plug', title: 'Connect my first spare router', when: 'About ten minutes', page: 'connect', pageLabel: 'Open Connect a router', steps: [
    'Follow the steps on Connect a router from top to bottom.', 'Copy the address it finds.', 'Open Routers, find the right card, enter the address and the version from the label.', 'Tick "This is a spare router" and press Save.', 'Press Inspect without login and wait 5 seconds for the result box.'] },
  { id: 'firmware', title: 'Decide on new firmware', when: 'Before you replace anything', page: 'fleet', pageLabel: 'Open Routers', steps: [
    'Inspect the router and check that it matches the card.', 'Read Firmware, Wi-Fi and Recovery on the card. Wi-Fi does not work on every router with new firmware.', 'Export the current settings on the router\'s page and store them under Backups.', 'For the R8000, Install firmware handles the files, the checks and the way back.', 'For other routers, take this step only with instructions for your exact version. A wrong file can make a router unusable.'] },
  { id: 'change', title: 'Make my first safe change', when: 'Needs a router with OpenWrt', page: 'controls', pageLabel: 'Open Router controls', steps: [
    'Open Router controls, choose the router and connect.', 'Pick something small, such as ad blocking, and press Review change.', 'Read what will change, then press Apply change.', 'Test within 90 seconds. Does a website still open?', 'Press Keep change if it works. If not, do nothing and it goes back by itself.', 'Repeat it once without pressing Keep, to see the safety net work.'] },
  { id: 'ap', title: 'Use a spare router to extend my network', when: 'Needs a router with OpenWrt and a cable to the main router', page: 'controls', pageLabel: 'Open Router controls', steps: [
    'Find a free address on your main network. Check Devices, and choose one the main router does not hand out.', 'Connect the PC to the spare router by cable and set up its Wi-Fi first.', 'Choose Access point, enter the free address and the main router\'s address, and review the change.', 'Give your PC\'s Ethernet a fixed address on that same network before you apply, or the router undoes the change.', 'Apply, wait until it answers, and keep the change.', 'Only now run a cable from the spare router\'s LAN port to a LAN port of the main router.'] },
];

export const PROBLEMS: [string, string][] = [
  ['A website stopped working after I turned on filters', 'Add it under Always allow, or turn off "Ads, stricter".'],
  ['"On, but not on air"', 'The radio refused the settings. Choose WPA2 only and check the country code.'],
  ['Inspect finds nothing', 'Check that the cable is in a numbered LAN port and that the address matches the one on Connect a router. The router needs about two minutes after switching on.'],
  ['"Is a gateway for this PC"', 'Tick "This is a spare router" on its card, save, and try again.'],
  ['"Belongs to a protected router"', 'That address is your main router. RouterDeck leaves it alone on purpose.'],
  ['"A different device is using this address"', 'Another router with the same address is plugged in. Connect one at a time, or press Forget pairing if you replaced it.'],
  ['"Certificate changed"', 'Normal after a reset or reinstall. Press Forget pairing and connect again. If you did neither, stop and check which device is connected.'],
  ['My PC lost internet after plugging in a router', 'Unplug the cable. Then do step 1 on Connect a router.'],
  ['I forgot the router\'s password', 'Hold its Reset button for about 10 seconds. This erases its settings.'],
  ['No Wi-Fi networks are shown', 'Turn on Location for desktop apps in Windows Settings, under Privacy & security.'],
  ['The router disappeared after a change', 'Wait two minutes. It restores its earlier settings by itself.'],
];

export const WORDS: [string, string][] = [
  ['Access point', 'A device that provides Wi-Fi for an existing network.'], ['Channel', 'The lane a Wi-Fi network uses. Neighbours on the same lane slow each other down.'],
  ['DHCP', 'The service that hands out addresses. Only one router per network should do this.'], ['DNS', 'The phone book of the internet. Turns names into addresses.'],
  ['Firewall', 'Decides which connections are let in.'], ['Firmware', 'The software inside a router.'], ['Flashing', 'Replacing the firmware. The riskiest step in this project.'],
  ['Gateway', 'The router your PC uses to reach the internet.'], ['IP address', 'A device\'s number on the network, such as 192.168.1.20. It can change.'], ['LAN port', 'Numbered port for your own devices.'],
  ['MAC or hardware address', 'A device\'s built-in number, such as a4:83:e7:00:11:22.'], ['OpenWrt', 'Free router firmware that RouterDeck can control.'], ['SSID', 'The name of a Wi-Fi network.'],
  ['UPnP', 'Lets devices open ports in the router by themselves. Handy, but risky.'], ['VPN', 'An encrypted tunnel for your traffic.'], ['WAN or Internet port', 'The port that leads towards the internet.'], ['WPA2 and WPA3', 'Wi-Fi security. WPA3 is newer and stronger.'],
];
