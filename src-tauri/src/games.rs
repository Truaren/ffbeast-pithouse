//! Watches for configured games, so auto profiles also work while the window
//! is hidden in the tray (where browser timers are throttled).

use std::sync::mpsc::{self, RecvTimeoutError, Sender};
use std::thread;
use std::time::Duration;

use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System};

const POLL_INTERVAL: Duration = Duration::from_secs(3);

pub struct GameWatcher {
    tx: Sender<Vec<String>>,
}

impl GameWatcher {
    /// `emit` is called when the first running executable of the list changes.
    pub fn spawn(emit: impl Fn(Option<String>) + Send + 'static) -> Self {
        let (tx, rx) = mpsc::channel::<Vec<String>>();
        thread::Builder::new()
            .name("games".into())
            .spawn(move || {
                let mut watched: Vec<String> = Vec::new();
                let mut current: Option<String> = None;
                loop {
                    // With nothing to look for, sleep until there is.
                    let update = if watched.is_empty() {
                        rx.recv().map_err(|_| RecvTimeoutError::Disconnected)
                    } else {
                        rx.recv_timeout(POLL_INTERVAL)
                    };
                    match update {
                        Ok(list) => watched = list,
                        Err(RecvTimeoutError::Timeout) => {}
                        Err(RecvTimeoutError::Disconnected) => return,
                    }
                    let found = if watched.is_empty() {
                        None
                    } else {
                        match running() {
                            Ok(running) => first_running(&watched, &running),
                            Err(e) => {
                                log::warn!("cannot list processes: {e}");
                                continue;
                            }
                        }
                    };
                    if found != current {
                        match &found {
                            Some(game) => log::info!("game started: {game}"),
                            None => log::info!("game closed"),
                        }
                        current.clone_from(&found);
                        emit(found);
                    }
                }
            })
            .expect("failed to start the game watcher");
        Self { tx }
    }

    pub fn watch(&self, executables: Vec<String>) {
        let _ = self.tx.send(executables);
    }
}

fn running() -> Result<Vec<String>, sysinfo::Error> {
    let mut system = System::new()?;
    system.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing());
    Ok(system
        .processes()
        .values()
        .map(|p| p.name().to_string_lossy().to_lowercase())
        .collect())
}

fn first_running(watched: &[String], running: &[String]) -> Option<String> {
    watched
        .iter()
        .find(|w| running.contains(&w.to_lowercase()))
        .cloned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn first_rule_wins_and_case_is_ignored() {
        let running = ["acs.exe".to_string(), "iracingsim64dx11.exe".to_string()];
        let rules = |r: &[&str]| r.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert_eq!(
            first_running(
                &rules(&["none.exe", "ACS.exe", "iRacingSim64DX11.exe"]),
                &running
            ),
            Some("ACS.exe".into())
        );
        assert_eq!(first_running(&rules(&["cs.exe"]), &running), None);
    }

    #[test]
    fn finds_a_real_process() {
        let me = std::env::current_exe().unwrap();
        let name = me.file_name().unwrap().to_string_lossy().to_string();
        let (tx, rx) = mpsc::channel();
        let watcher = GameWatcher::spawn(move |g| tx.send(g).unwrap());
        watcher.watch(vec![name.clone()]);
        assert_eq!(
            rx.recv_timeout(Duration::from_secs(10)).unwrap(),
            Some(name)
        );
        watcher.watch(vec![]);
        assert_eq!(rx.recv_timeout(Duration::from_secs(10)).unwrap(), None);
    }
}
