// Слушает то, что играет на компьютере (Windows: WASAPI loopback, Mac: системный перехват звука, нужен macOS 14.6+). Ничего не записывает:
// наружу уходят только громкость, басы и 14 полосок для эквалайзера.
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use tauri::{AppHandle, Emitter};

// захват системного звука на Mac есть только с macOS 14.6: на старых системах пухосос живёт без танцев
#[cfg(target_os = "macos")]
fn mac_ok() -> bool {
    let Ok(out) = std::process::Command::new("sw_vers").arg("-productVersion").output() else { return false };
    let v = String::from_utf8_lossy(&out.stdout);
    let mut p = v.trim().split('.').map(|x| x.parse::<u32>().unwrap_or(0));
    let (a, b) = (p.next().unwrap_or(0), p.next().unwrap_or(0));
    a > 14 || (a == 14 && b >= 6)
}
#[cfg(not(target_os = "macos"))]
fn mac_ok() -> bool {
    true
}

static STARTED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

pub fn start(app: AppHandle) {
    // включить можно много раз, слушаем один раз
    if STARTED.swap(true, std::sync::atomic::Ordering::SeqCst) || !mac_ok() {
        return;
    }
    std::thread::spawn(move || {
        let Some(device) = cpal::default_host().default_output_device() else { return };
        let Ok(config) = device.default_output_config() else { return };
        if config.sample_format() != cpal::SampleFormat::F32 {
            return;
        }
        let channels = config.channels() as usize;
        let rate = config.sample_rate() as f32;
        // фильтр низких частот около 150 Гц
        let k = 1.0 - (-2.0 * std::f32::consts::PI * 150.0 / rate).exp();
        let window = (rate / 30.0) as usize;
        let (mut low, mut sum, mut bass, mut n) = (0.0f32, 0.0f32, 0.0f32, 0usize);
        // частоты полосок: от 60 Гц до 12 кГц, равными шагами на слух
        let coef: Vec<f32> = (0..14).map(|i| 2.0 * (2.0 * std::f32::consts::PI * 60.0 * 200f32.powf(i as f32 / 13.0) / rate).cos()).collect();
        let mut buf: Vec<f32> = Vec::with_capacity(window);
        let stream = device.build_input_stream(
            config.into(),
            move |data: &[f32], _| {
                for frame in data.chunks(channels) {
                    let x = frame.iter().sum::<f32>() / channels as f32;
                    low += k * (x - low);
                    sum += x * x;
                    bass += low * low;
                    n += 1;
                    buf.push(x);
                    if n >= window {
                        // алгоритм Гёрцеля: сила звука на каждой частоте
                        let bands: Vec<f32> = coef
                            .iter()
                            .map(|c| {
                                let (mut a, mut b) = (0.0f32, 0.0f32);
                                for v in &buf {
                                    let s = v + c * a - b;
                                    b = a;
                                    a = s;
                                }
                                (a * a + b * b - c * a * b).max(0.0).sqrt() * 2.0 / n as f32
                            })
                            .collect();
                        buf.clear();
                        let _ = app.emit("audio", ((sum / n as f32).sqrt(), (bass / n as f32).sqrt(), bands));
                        sum = 0.0;
                        bass = 0.0;
                        n = 0;
                    }
                }
            },
            |e| eprintln!("звук: {e}"),
            None,
        );
        let Ok(stream) = stream else { return };
        if stream.play().is_ok() {
            loop {
                std::thread::park();
            }
        }
    });
}
