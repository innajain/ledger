{
  description = "Tools for developing Ledger";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-26.11";

  outputs = { nixpkgs, ... }:
    let
      pkgs = nixpkgs.legacyPackages.aarch64-linux;
    in {
      devShells.aarch64-linux.default = pkgs.mkShell {
        packages = [
          pkgs.nodejs_26
          pkgs.pnpm_12
          pkgs.postgresql_17
        ];
      };
    };
}
