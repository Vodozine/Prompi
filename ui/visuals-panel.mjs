// The slider controls linear gain. Position the engraved dB marks on that same scale.
const faderScale = [0, -1, -2, -3, -4, -5, -6, -7, -8, -9, -10, -12, -15, -20, -26, -Infinity]
  .map((db) => {
    const label = [0, -3, -6, -12, -20, -Infinity].includes(db)
    const text = db === -Infinity ? '−∞' : String(db).replace('-', '−')
    return `<span data-db="${db}" style="bottom:${100 * 10 ** (db / 20)}%">${label ? text : ''}</span>`
  })
  .join('')

export function panel(icon) {
  return `
  <div class="vs-top">
    <div class="vs-views" role="group" aria-label="Operator view">
      <button id="vsClose" title="Return to lyrics. Playback continues.">${icon('arrow-left')} Prompter</button>
      <button id="vsVisuals" aria-pressed="true">${icon('clapperboard')} Visuals</button>
      <button id="vsDashboard" aria-pressed="false">${icon('layout-grid')} Dashboard</button>
    </div>
    <span id="vsTitle"></span>
    <div class="vs-row vs-dash-only">
      <span id="vsPerformer"></span>
      <button id="vsBlankLyrics" hidden></button>
    </div>
    <button id="vsOpen">${icon('folder-open')} Open show</button>
    <button id="vsSave">${icon('hard-drive')} Save linked</button>
    <button id="vsPack">${icon('download')} Export portable</button>
  </div>
  <div class="vs-work">
    <section class="vs-script vs-dash-only" aria-label="Live prompter">
      <div class="vs-row vs-script-title">
        <strong id="vsNow"></strong>
        <span id="vsRunning"></span>
      </div>
      <div id="vsReader"></div>
      <div class="vs-row vs-script-tools">
        <button id="vsUp" title="Back one line">${icon('chevron-up')}</button>
        <button id="vsDown" title="Forward one line">${icon('chevron-down')}</button>
        <button id="vsSlower" title="Slow down">${icon('minus')}</button>
        <span id="vsSpeed"></span>
        <button id="vsFaster" title="Speed up">${icon('plus')}</button>
      </div>
    </section>
    <section class="vs-library">
      <div class="vs-row"><strong>Media</strong>
        <div class="vs-media-views" role="group" aria-label="Media view">
          <button id="vsList" aria-label="List" title="List · Drag to reorder" aria-controls="vsClips">${icon('list-music')}</button>
          <button id="vsGrid" aria-label="Thumbnails" title="Thumbnails" aria-controls="vsClips">${icon('layout-grid')}</button>
        </div>
        <button id="vsAdd" class="vs-soft" aria-label="Add files" title="Add files">${icon('plus')}<span>Add files</span></button>
      </div>
      <input type="search" id="vsSearch" placeholder="Search media" aria-label="Search media">
      <div id="vsClips"></div>
      <div id="vsMediaMenu" popover="auto"></div>
      <div id="vsInspector" hidden>
        <div class="vs-row"><strong id="vsFilename"></strong>
          <button id="vsRelink" title="Relink file">${icon('folder-open')}</button>
          <button id="vsRemove" title="Remove from library">${icon('trash-2')}</button>
        </div>
        <label id="vsLyricsLabel" title="Start scrolling this song when the video goes live">Start lyrics<select id="vsLyrics"></select></label>
        <label id="vsEndLabel">At end<select id="vsEnd"><option value="loop">Loop</option><option value="hold">Hold last frame</option><option value="fade">Fade to black</option></select></label>
        <label id="vsBlackLabel">In blackout<select id="vsBlackMode"><option value="continue">Keep playing</option><option value="pause">Pause after fade</option></select></label>
        <label id="vsFitLabel">Framing<select id="vsFit"><option value="contain">Show whole clip</option><option value="cover">Fill and crop</option></select></label>
      </div>
    </section>
    <section class="vs-center">
      <div class="vs-row vs-groupbar">
        <div id="vsGroups"></div>
        <button id="vsCueNext" disabled>${icon('skip-forward')} Cue next</button>
        <button id="vsLayout">${icon('layout-grid')} Screen layout</button>
      </div>
      <div id="vsSwitcher">
        <div class="vs-monitors">
          <section class="vs-monitor">
            <div class="vs-cap"><i></i>Preview <span id="vsPreviewName"></span></div>
            <div class="vs-view"><canvas id="vsPreview"></canvas><span id="vsPreviewEmpty">Choose a visual</span></div>
            <div class="vs-row"><button id="vsAudition" title="Play silent preview"></button><input id="vsCueSeek" aria-label="Preview position" type="range" step="0.01" min="0" value="0"><time id="vsPreviewTime"></time></div>
          </section>
          <section class="vs-monitor vs-program">
            <div class="vs-cap"><i></i>Live <span id="vsLiveName"></span></div>
            <div class="vs-view"><canvas id="vsLive"></canvas><span id="vsLiveEmpty">No clip live</span></div>
            <div class="vs-row"><button id="vsRestart" title="Restart video">${icon('rotate-ccw')}</button><button id="vsPlay" title="Play or pause video"></button><button id="vsStop" title="Stop and clear live visual">${icon('square')}</button><input id="vsLiveSeek" aria-label="Live video position" type="range" step="0.01" min="0" value="0"><time id="vsLiveTime"></time></div>
          </section>
        </div>
        <div class="vs-row vs-switch">
          <button id="vsCut">Cut</button><button id="vsTake" class="primary" title="Fade Preview to Live for this group">Go Live ${icon('arrow-right')}</button>
          <label>Fade <input type="number" id="vsTransition" min="0" max="15" step="0.1"> s</label>
          <button id="vsTakeAll" title="Send all prepared previews live together">Go Live (All)</button>
          <button id="vsBlack"></button>
        </div>
      </div>
      <div class="vs-row vs-stagebar"><strong>Virtual stage</strong><small id="vsRouteCount"></small><button id="vsBlackAll">Blackout all</button></div>
      <div id="vsHealth" role="status" hidden></div>
      <div id="vsMap"><div id="vsSurface"></div></div>
      <div id="vsRouting" hidden>
        <div class="vs-row"><strong>Drag screens to arrange</strong><button id="vsNewScreen">+ Screen</button><button id="vsNewGroup">+ Group</button></div>
        <div class="vs-grid">
          <label>Screen<input id="vsScreenName" maxlength="40"></label>
          <label>Group<select id="vsGroup"></select></label>
          <div class="vs-output-field">
            <label for="vsOutput">Video output</label>
            <button id="vsOutput" popovertarget="vsOutputPanel">${icon('monitor')}<span id="vsOutputName"></span>${icon('chevron-down')}</button>
            <div id="vsOutputPanel" popover="auto" role="group" aria-labelledby="vsOutputTitle">
              <strong id="vsOutputTitle"></strong>
              <small id="vsOutputHelp"></small>
              <div id="vsDisplayList"></div>
              <button id="vsStopOutput">Stop output</button>
            </div>
          </div>
        </div>
        <div class="vs-row vs-dimensions">
          ${['X', 'Y', 'W', 'H'].map((v, i) => '<label>' + ['Left', 'Top', 'Width', 'Height'][i] + '<input type="number" id="vs' + v + '" step="1"></label>').join('')}
          <button id="vsRemoveScreen" title="Remove virtual screen">${icon('trash-2')}</button>
        </div>
        <div class="vs-grid">
          <label>Group name<input id="vsGroupName" maxlength="40"></label>
          <label>Picture<select id="vsMode"><option value="copy">Same on each</option><option value="span">Panorama</option></select></label>
          <button id="vsRemoveGroup" title="Move screens to another group first">Delete empty group</button>
        </div>
        <small>Pick a screen above, then choose its monitor. Leave it disconnected to rehearse here.</small>
      </div>
    </section>
    <section class="vs-mixer">
      <div class="vs-row"><strong>Audio</strong><button id="vsMuteAll" title="Mute the entire audio mix">Mute all</button></div>
      <div class="vs-audio-field">
        <label for="vsAudioOutput">Audio output</label>
        <button id="vsTestAudio" title="Play a quiet test tone through Master" disabled>Test</button>
        <select id="vsAudioOutput" disabled><option value="">System default</option></select>
      </div>
      <label>Music track<select id="vsMusic"></select></label>
      <div id="vsQueuedMusic" class="vs-row" hidden>
        <button id="vsSwitchMusic" class="vs-soft"></button>
        <button id="vsCancelMusic" title="Cancel queued music" aria-label="Cancel queued music">${icon('x')}</button>
      </div>
      <div class="vs-row vs-music-transport">
        <button id="vsMusicPlay" title="Play or pause music"></button>
        <input type="range" aria-label="Music position" min="0" value="0" step="0.01" id="vsMusicSeek">
        <time id="vsMusicTime"></time>
      </div>
      <div class="vs-audio-field">
        <label for="vsSource">Video sound</label>
        <button id="vsEnableSound" hidden>Enable</button>
        <select id="vsSource"></select>
      </div>
      <div id="vsFaders">
        ${['music', 'video', 'master']
          .map(
            (name) => `
          <div class="vs-channel" data-channel="${name}">
            <strong>${name}</strong>
            <output id="vsValue-${name}" for="vsLevel-${name}"></output>
            <div class="vs-fader">
              <div class="vs-meter" aria-hidden="true"><i id="vsMeter-${name}"></i></div>
              <div class="vs-scale" aria-hidden="true">${faderScale}</div>
              <input type="range" aria-label="${name} volume" aria-orientation="vertical" id="vsLevel-${name}" min="0" max="100" step="1">
            </div>
            <button id="vsMute-${name}" aria-label="Mute ${name}">Mute</button>
          </div>`,
          )
          .join('')}
      </div>
      <label>Blackout audio fade <input id="vsFade" type="number" min="0.05" max="15" step="0.05"> s</label>
      <small>Music continues through blackout. Preview is always silent.</small>
    </section>
  </div>
  <div class="vs-bottom">
    <div class="vs-row">
      <button id="vsPrev" title="Previous song">${icon('skip-back')}</button>
      <button id="vsPrompt" title="Play or pause prompter"></button>
      <button id="vsNext" title="Next song">${icon('skip-forward')}</button>
      <select id="vsSong" aria-label="Cue song"></select>
      <span id="vsLine"></span>
      <button id="vsFollow" title="Load this song’s saved visual when the song changes">Follow song</button>
      <button id="vsAssign" title="Remember Preview for this song and group">Save cue</button>
      <button id="vsUnassign" title="Remove this song’s cue">${icon('undo-2')}</button>
    </div>
    <div id="vsStatus" role="status"></div>
  </div>`
}
