import sys
import subprocess
from pathlib import Path

# Add backend to sys.path
backend_dir = Path(r"d:\gg\backend").absolute()
sys.path.append(str(backend_dir))

from app.services.video_service import build_ffmpeg_command, resolve_target_dimensions

def main():
    input_path = r"d:\gg\test_assets\sample_30fps.mp4"
    output_path = r"d:\gg\test_assets\output_test.mp4"
    
    # Remove output if it exists
    if Path(output_path).exists():
        Path(output_path).unlink()

    print(f"Resolving dimensions for {input_path}...")
    target_width, target_height = resolve_target_dimensions(input_path, default_width=1080, default_height=1920)
    print(f"Target dimensions: {target_width}x{target_height}")
    
    cmd = build_ffmpeg_command(
        input_path=input_path,
        output_path=output_path,
        target_fps=60,
        width=target_width,
        height=target_height,
        bitrate_kbps=10000,
        codec="libx264"
    )
    
    print("\nRunning FFmpeg command:")
    print(" ".join(cmd))
    
    print("\nProcessing... (This might take a while depending on minterpolate)")
    
    result = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    
    if result.returncode == 0:
        print("\nSUCCESS! Video processed.")
        print(f"Output saved to: {output_path}")
    else:
        print("\nERROR:")
        print(result.stderr[-2000:])

if __name__ == "__main__":
    main()
